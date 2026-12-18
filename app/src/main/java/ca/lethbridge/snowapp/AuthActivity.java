package ca.lethbridge.snowapp;
import android.os.Bundle;
import android.view.View;
import android.widget.*;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.button.MaterialButtonToggleGroup;
import com.google.android.material.textfield.TextInputEditText;
import com.google.android.material.textfield.TextInputLayout;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.firestore.FieldValue;
import com.google.firebase.firestore.FirebaseFirestore;
import java.util.HashMap;
import java.util.Map;

public class AuthActivity extends AppCompatActivity {
  private boolean signupMode = false;
  private FirebaseAuth auth;
  private FirebaseFirestore db;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    EdgeToEdge.enable(this);
    super.onCreate(savedInstanceState);
    setContentView(R.layout.activity_auth);
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.auth_root), (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return insets;
    });
    auth = FirebaseAuth.getInstance();
    db = FirebaseFirestore.getInstance();
    MaterialToolbar tb = findViewById(R.id.toolbar_auth);
    tb.setNavigationOnClickListener(v -> finish());
    MaterialButtonToggleGroup toggle = findViewById(R.id.toggle_auth_mode);
    TextInputLayout tilName = findViewById(R.id.til_name);
    TextInputLayout tilHood = findViewById(R.id.til_auth_hood);
    TextInputEditText etName = findViewById(R.id.et_name);
    TextInputEditText etEmail = findViewById(R.id.et_email);
    TextInputEditText etPw = findViewById(R.id.et_password);
    AutoCompleteTextView actvHood = findViewById(R.id.actv_auth_hood);
    MaterialButton btnSubmit = findViewById(R.id.btn_auth_submit);
    MaterialButton btnReset = findViewById(R.id.btn_reset_pw);
    ProgressBar progress = findViewById(R.id.auth_progress);
    actvHood.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_dropdown_item_1line, Models.NEIGHBOURHOODS));

    toggle.addOnButtonCheckedListener((g, id, checked) -> {
      if (!checked) return;
      signupMode = (id == R.id.btn_mode_signup);
      tilName.setVisibility(signupMode ? View.VISIBLE : View.GONE);
      tilHood.setVisibility(signupMode ? View.VISIBLE : View.GONE);
      btnReset.setVisibility(signupMode ? View.GONE : View.VISIBLE);
      btnSubmit.setText(signupMode ? "Create Account" : "Log In");
      tb.setTitle(signupMode ? "Create Account" : "Account Sign In");
    });

    btnReset.setOnClickListener(v -> {
      String email = txt(etEmail);
      if (email.isEmpty()) { toast("Enter your email first."); return; }
      auth.sendPasswordResetEmail(email)
        .addOnSuccessListener(x -> toast("Password reset email sent."))
        .addOnFailureListener(e -> toast(e.getMessage()));
    });

    btnSubmit.setOnClickListener(v -> {
      String email = txt(etEmail), pw = txt(etPw), name = txt(etName);
      String hood = actvHood.getText() != null ? actvHood.getText().toString().trim() : "";
      if (email.isEmpty() || pw.length() < 6) { toast("Enter a valid email and 6+ character password."); return; }
      if (signupMode && name.isEmpty()) { toast("Enter your full name."); return; }
      progress.setVisibility(View.VISIBLE);
      btnSubmit.setEnabled(false);

      if (signupMode) {
        auth.createUserWithEmailAndPassword(email, pw).addOnSuccessListener(res -> {
          String uid = res.getUser().getUid();
          Map<String, Object> profile = new HashMap<>();
          profile.put("displayName", name);
          profile.put("neighbourhood", hood);
          profile.put("phone", "");
          profile.put("bio", "");
          profile.put("avgRating", 0.0);
          profile.put("reviewCount", 0L);
          profile.put("createdAt", FieldValue.serverTimestamp());
          db.collection("users").document(uid).set(profile)
            .addOnSuccessListener(x -> { toast("Account created!"); finish(); })
            .addOnFailureListener(e -> { progress.setVisibility(View.GONE); btnSubmit.setEnabled(true); toast("Auth OK, profile error: " + e.getMessage()); });
        }).addOnFailureListener(e -> { progress.setVisibility(View.GONE); btnSubmit.setEnabled(true); toast(e.getMessage()); });
      } else {
        auth.signInWithEmailAndPassword(email, pw)
          .addOnSuccessListener(res -> { toast("Signed in!"); finish(); })
          .addOnFailureListener(e -> { progress.setVisibility(View.GONE); btnSubmit.setEnabled(true); toast(e.getMessage()); });
      }
    });
  }

  private String txt(TextInputEditText et) { return et.getText() != null ? et.getText().toString().trim() : ""; }
  private void toast(String msg) { Toast.makeText(this, msg != null ? msg : "Error", Toast.LENGTH_SHORT).show(); }
}
