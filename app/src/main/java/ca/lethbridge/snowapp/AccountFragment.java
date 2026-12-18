package ca.lethbridge.snowapp;
import android.content.Intent;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.AutoCompleteTextView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import com.google.android.material.textfield.TextInputEditText;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.SetOptions;
import java.util.HashMap;
import java.util.Map;

public class AccountFragment extends Fragment {
  private FirebaseAuth auth;
  private FirebaseFirestore db;
  private View cardGuest, layoutSignedIn;
  private TextView tvEmail, tvRating;
  private TextInputEditText etName, etPhone, etBio;
  private AutoCompleteTextView actvHood;

  @Nullable @Override
  public View onCreateView(@NonNull LayoutInflater inf, @Nullable ViewGroup c, @Nullable Bundle s) {
    View v = inf.inflate(R.layout.fragment_account, c, false);
    auth = FirebaseAuth.getInstance();
    db = FirebaseFirestore.getInstance();
    cardGuest = v.findViewById(R.id.card_guest);
    layoutSignedIn = v.findViewById(R.id.layout_signed_in);
    tvEmail = v.findViewById(R.id.tv_acct_email);
    tvRating = v.findViewById(R.id.tv_acct_rating);
    etName = v.findViewById(R.id.et_acct_name);
    actvHood = v.findViewById(R.id.actv_acct_hood);
    etPhone = v.findViewById(R.id.et_acct_phone);
    etBio = v.findViewById(R.id.et_acct_bio);
    actvHood.setAdapter(new ArrayAdapter<>(requireContext(), android.R.layout.simple_dropdown_item_1line, Models.NEIGHBOURHOODS));
    v.findViewById(R.id.btn_acct_login).setOnClickListener(b -> startActivity(new Intent(requireContext(), AuthActivity.class)));
    v.findViewById(R.id.btn_view_my_reviews).setOnClickListener(b -> {
      FirebaseUser u = auth.getCurrentUser(); if (u == null) return;
      Intent i = new Intent(requireContext(), WorkerProfileActivity.class);
      i.putExtra(WorkerProfileActivity.EXTRA_UID, u.getUid());
      i.putExtra(WorkerProfileActivity.EXTRA_NAME, txt(etName));
      startActivity(i);
    });
    v.findViewById(R.id.btn_save_profile).setOnClickListener(b -> saveProfile());
    v.findViewById(R.id.btn_sign_out).setOnClickListener(b -> { auth.signOut(); refreshUI(); });
    return v;
  }

  @Override public void onResume() { super.onResume(); refreshUI(); }

  private void refreshUI() {
    FirebaseUser u = auth.getCurrentUser();
    if (u == null) { cardGuest.setVisibility(View.VISIBLE); layoutSignedIn.setVisibility(View.GONE); return; }
    cardGuest.setVisibility(View.GONE); layoutSignedIn.setVisibility(View.VISIBLE);
    tvEmail.setText(u.getEmail());
    db.collection("users").document(u.getUid()).get().addOnSuccessListener(d -> {
      if (!isAdded() || !d.exists()) return;
      etName.setText(Models.str(d.getString("displayName")));
      actvHood.setText(Models.str(d.getString("neighbourhood")), false);
      etPhone.setText(Models.str(d.getString("phone")));
      etBio.setText(Models.str(d.getString("bio")));
      Double avg = d.getDouble("avgRating"); Long cnt = d.getLong("reviewCount");
      tvRating.setText(cnt != null && cnt > 0 ? Models.formatRating(avg != null ? avg : 0.0, cnt) : "No reviews yet");
    });
  }

  private void saveProfile() {
    FirebaseUser u = auth.getCurrentUser(); if (u == null) return;
    Map<String, Object> updates = new HashMap<>();
    updates.put("displayName", txt(etName));
    updates.put("neighbourhood", actvHood.getText().toString().trim());
    updates.put("phone", txt(etPhone));
    updates.put("bio", txt(etBio));
    db.collection("users").document(u.getUid()).set(updates, SetOptions.merge())
      .addOnSuccessListener(x -> { if (isAdded()) Toast.makeText(getContext(), "Profile saved!", Toast.LENGTH_SHORT).show(); })
      .addOnFailureListener(e -> { if (isAdded()) Toast.makeText(getContext(), e.getMessage(), Toast.LENGTH_SHORT).show(); });
  }

  private String txt(TextInputEditText et) { return et.getText() != null ? et.getText().toString().trim() : ""; }
}
