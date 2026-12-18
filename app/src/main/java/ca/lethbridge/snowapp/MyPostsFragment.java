package ca.lethbridge.snowapp;
import android.content.Intent;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.*;
import java.util.*;

public class MyPostsFragment extends Fragment {
  private FirebaseFirestore db;
  private ListingAdapter adapter;
  private ListenerRegistration reg;
  private View signedOutBox, fab;
  private SwipeRefreshLayout swipe;
  private TextView tvEmpty;
  private final Map<String, Models.UserRating> myRating = new HashMap<>();

  @Nullable @Override
  public View onCreateView(@NonNull LayoutInflater inf, @Nullable ViewGroup c, @Nullable Bundle s) {
    View v = inf.inflate(R.layout.fragment_my_posts, c, false);
    db = FirebaseFirestore.getInstance();
    signedOutBox = v.findViewById(R.id.my_posts_signed_out);
    swipe = v.findViewById(R.id.swipe_myposts);
    tvEmpty = v.findViewById(R.id.tv_myposts_empty);
    fab = v.findViewById(R.id.fab_myposts_add);
    RecyclerView rv = v.findViewById(R.id.rv_myposts);
    rv.setLayoutManager(new LinearLayoutManager(requireContext()));
    adapter = new ListingAdapter(true, new ListingAdapter.OwnerActions() {
      @Override public void onToggleActive(Models.Listing l) {
        db.collection("listings").document(l.id).update("active", !l.active)
          .addOnFailureListener(e -> { if (isAdded()) Toast.makeText(getContext(), e.getMessage(), Toast.LENGTH_SHORT).show(); });
      }
      @Override public void onDelete(Models.Listing l) {
        new MaterialAlertDialogBuilder(requireContext())
          .setTitle("Delete Listing?").setMessage("Remove your " + l.neighbourhood + " post permanently?")
          .setNegativeButton("Cancel", null)
          .setPositiveButton("Delete", (d, w) -> db.collection("listings").document(l.id).delete()
            .addOnFailureListener(e -> { if (isAdded()) Toast.makeText(getContext(), e.getMessage(), Toast.LENGTH_SHORT).show(); }))
          .show();
      }
    });
    rv.setAdapter(adapter);
    v.findViewById(R.id.btn_myposts_signin).setOnClickListener(b -> startActivity(new Intent(requireContext(), AuthActivity.class)));
    fab.setOnClickListener(b -> startActivity(new Intent(requireContext(), CreateListingActivity.class)));
    swipe.setOnRefreshListener(this::attach);
    return v;
  }

  @Override public void onResume() { super.onResume(); attach(); }

  private void attach() {
    if (reg != null) { reg.remove(); reg = null; }
    FirebaseUser u = FirebaseAuth.getInstance().getCurrentUser();
    if (u == null) {
      signedOutBox.setVisibility(View.VISIBLE); swipe.setVisibility(View.GONE); fab.setVisibility(View.GONE); return;
    }
    signedOutBox.setVisibility(View.GONE); swipe.setVisibility(View.VISIBLE); fab.setVisibility(View.VISIBLE);
    db.collection("users").document(u.getUid()).get().addOnSuccessListener(d -> {
      if (d.exists()) {
        Double avg = d.getDouble("avgRating"); Long cnt = d.getLong("reviewCount");
        myRating.put(u.getUid(), new Models.UserRating(avg != null ? avg : 0.0, cnt != null ? cnt : 0L));
      }
    });
    reg = db.collection("listings").whereEqualTo("ownerUid", u.getUid()).addSnapshotListener((snap, err) -> {
      if (!isAdded()) return;
      swipe.setRefreshing(false);
      if (err != null || snap == null) return;
      List<Models.Listing> list = new ArrayList<>();
      for (DocumentSnapshot d : snap.getDocuments()) list.add(Models.Listing.fromDoc(d));
      list.sort(Comparator.comparingLong((Models.Listing l) -> l.createdAtMs).reversed());
      adapter.setData(list, myRating);
      tvEmpty.setVisibility(list.isEmpty() ? View.VISIBLE : View.GONE);
    });
  }

  @Override public void onPause() { super.onPause(); if (reg != null) { reg.remove(); reg = null; } }
}
