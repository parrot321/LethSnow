package ca.lethbridge.snowapp;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.RatingBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.textfield.TextInputEditText;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.*;
import java.util.*;

public class WorkerProfileActivity extends AppCompatActivity {
  public static final String EXTRA_UID = "extra_uid";
  public static final String EXTRA_NAME = "extra_name";
  private FirebaseFirestore db;
  private String targetUid;
  private ReviewAdapter adapter;
  private ListenerRegistration reviewListener;
  private TextView tvName, tvHood, tvRating, tvBio, tvEmpty;
  private MaterialButton btnText, btnWrite;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    EdgeToEdge.enable(this);
    super.onCreate(savedInstanceState);
    setContentView(R.layout.activity_worker_profile);
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.profile_root), (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return insets;
    });
    targetUid = getIntent().getStringExtra(EXTRA_UID);
    if (targetUid == null || targetUid.isEmpty()) { finish(); return; }
    db = FirebaseFirestore.getInstance();
    MaterialToolbar tb = findViewById(R.id.toolbar_profile);
    tb.setNavigationOnClickListener(v -> finish());
    tvName = findViewById(R.id.tv_prof_name);
    tvHood = findViewById(R.id.tv_prof_hood);
    tvRating = findViewById(R.id.tv_prof_rating);
    tvBio = findViewById(R.id.tv_prof_bio);
    tvEmpty = findViewById(R.id.tv_reviews_empty);
    btnText = findViewById(R.id.btn_prof_text);
    btnWrite = findViewById(R.id.btn_write_review);
    tvName.setText(Models.str(getIntent().getStringExtra(EXTRA_NAME), "Lethbridge Member"));

    RecyclerView rv = findViewById(R.id.rv_reviews);
    rv.setLayoutManager(new LinearLayoutManager(this));
    adapter = new ReviewAdapter();
    rv.setAdapter(adapter);

    FirebaseUser me = FirebaseAuth.getInstance().getCurrentUser();
    if (me != null && me.getUid().equals(targetUid)) {
      btnWrite.setVisibility(View.GONE);
    } else {
      btnWrite.setOnClickListener(v -> {
        FirebaseUser cur = FirebaseAuth.getInstance().getCurrentUser();
        if (cur == null) startActivity(new Intent(this, AuthActivity.class));
        else showReviewDialog(cur);
      });
    }
    loadProfile();
    listenReviews();
  }

  private void loadProfile() {
    db.collection("users").document(targetUid).get().addOnSuccessListener(d -> {
      if (!d.exists()) return;
      tvName.setText(Models.str(d.getString("displayName"), "Lethbridge Member"));
      String hood = Models.str(d.getString("neighbourhood"));
      tvHood.setText(hood.isEmpty() ? "Lethbridge, AB" : hood + ", Lethbridge");
      Double avg = d.getDouble("avgRating");
      Long cnt = d.getLong("reviewCount");
      tvRating.setText(cnt != null && cnt > 0 ? Models.formatRating(avg != null ? avg : 0.0, cnt) : "No reviews yet");
      String bio = Models.str(d.getString("bio"));
      tvBio.setText(bio.isEmpty() ? "No bio added yet." : bio);
      String phone = Models.str(d.getString("phone"));
      if (!phone.isEmpty()) {
        btnText.setVisibility(View.VISIBLE);
        btnText.setOnClickListener(v -> startActivity(new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + phone))));
      }
    });
  }

  private void listenReviews() {
    reviewListener = db.collection("reviews").whereEqualTo("targetUid", targetUid)
      .addSnapshotListener((snap, err) -> {
        if (err != null || snap == null) return;
        List<Models.Review> list = new ArrayList<>();
        for (DocumentSnapshot d : snap.getDocuments()) list.add(Models.Review.fromDoc(d));
        list.sort(Comparator.comparingLong((Models.Review r) -> r.createdAtMs).reversed());
        adapter.setData(list);
        tvEmpty.setVisibility(list.isEmpty() ? View.VISIBLE : View.GONE);
      });
  }

  private void showReviewDialog(FirebaseUser cur) {
    View view = LayoutInflater.from(this).inflate(R.layout.dialog_review, null);
    RatingBar rb = view.findViewById(R.id.rb_review);
    TextInputEditText etComment = view.findViewById(R.id.et_review_comment);
    new MaterialAlertDialogBuilder(this)
      .setTitle("Leave a Review").setView(view).setNegativeButton("Cancel", null)
      .setPositiveButton("Post", (d, w) -> {
        long stars = Math.max(1L, Math.min(5L, Math.round(rb.getRating())));
        String comment = etComment.getText() != null ? etComment.getText().toString().trim() : "";
        if (comment.isEmpty()) { Toast.makeText(this, "Add a brief comment.", Toast.LENGTH_SHORT).show(); return; }
        submitReview(cur, stars, comment);
      }).show();
  }

  private void submitReview(FirebaseUser cur, long stars, String comment) {
    db.collection("users").document(cur.getUid()).get().addOnSuccessListener(meDoc -> {
      String myName = Models.str(meDoc.getString("displayName"), "Lethbridge Member");
      DocumentReference userRef = db.collection("users").document(targetUid);
      DocumentReference revRef = db.collection("reviews").document(targetUid + "_" + cur.getUid());
      db.runTransaction(tx -> {
        DocumentSnapshot userSnap = tx.get(userRef);
        DocumentSnapshot oldRev = tx.get(revRef);
        if (!userSnap.exists()) throw new FirebaseFirestoreException("Profile not found", FirebaseFirestoreException.Code.NOT_FOUND);
        double oldAvg = userSnap.getDouble("avgRating") != null ? userSnap.getDouble("avgRating") : 0.0;
        long oldCount = userSnap.getLong("reviewCount") != null ? userSnap.getLong("reviewCount") : 0L;
        double sum = oldAvg * oldCount;
        long newCount;
        if (oldRev.exists() && oldRev.getLong("rating") != null) {
          sum = sum - oldRev.getLong("rating") + stars; newCount = oldCount;
        } else {
          sum = sum + stars; newCount = oldCount + 1;
        }
        Map<String, Object> rev = new HashMap<>();
        rev.put("targetUid", targetUid);
        rev.put("reviewerUid", cur.getUid());
        rev.put("reviewerName", myName);
        rev.put("rating", stars);
        rev.put("comment", comment);
        rev.put("createdAt", FieldValue.serverTimestamp());
        tx.set(revRef, rev);
        tx.update(userRef, "avgRating", newCount > 0 ? sum / newCount : 0.0, "reviewCount", newCount);
        return null;
      }).addOnSuccessListener(x -> { Toast.makeText(this, "Review posted!", Toast.LENGTH_SHORT).show(); loadProfile(); })
        .addOnFailureListener(e -> Toast.makeText(this, e.getMessage(), Toast.LENGTH_SHORT).show());
    });
  }

  @Override protected void onDestroy() { super.onDestroy(); if (reviewListener != null) reviewListener.remove(); }
}
