package ca.lethbridge.snowapp;
import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.AutoCompleteTextView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.button.MaterialButtonToggleGroup;
import com.google.android.material.chip.Chip;
import com.google.android.material.chip.ChipGroup;
import com.google.android.material.textfield.TextInputEditText;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.FieldValue;
import com.google.firebase.firestore.FirebaseFirestore;
import java.util.*;

public class CreateListingActivity extends AppCompatActivity {
  private FirebaseFirestore db;
  private String ownerName = "Lethbridge Member";

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    EdgeToEdge.enable(this);
    super.onCreate(savedInstanceState);
    setContentView(R.layout.activity_create_listing);
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.create_root), (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return insets;
    });
    FirebaseUser user = FirebaseAuth.getInstance().getCurrentUser();
    if (user == null) { Toast.makeText(this, "Please sign in first.", Toast.LENGTH_SHORT).show(); finish(); return; }
    db = FirebaseFirestore.getInstance();
    MaterialToolbar tb = findViewById(R.id.toolbar_create);
    tb.setNavigationOnClickListener(v -> finish());
    MaterialButtonToggleGroup toggleType = findViewById(R.id.toggle_type);
    MaterialButtonToggleGroup toggleUnit = findViewById(R.id.toggle_unit);
    AutoCompleteTextView actvZone = findViewById(R.id.actv_zone);
    AutoCompleteTextView actvHood = findViewById(R.id.actv_hood);
    ChipGroup chipDays = findViewById(R.id.chip_group_days);
    TextInputEditText etTime = findViewById(R.id.et_time_window);
    TextInputEditText etRate = findViewById(R.id.et_rate);
    TextInputEditText etPhone = findViewById(R.id.et_listing_phone);
    TextInputEditText etNotes = findViewById(R.id.et_notes);
    MaterialButton btnPublish = findViewById(R.id.btn_publish);

    actvZone.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_dropdown_item_1line, Models.ZONES));
    actvZone.setText(Models.ZONES[0], false);
    actvHood.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_dropdown_item_1line, Models.NEIGHBOURHOODS));

    db.collection("users").document(user.getUid()).get().addOnSuccessListener(doc -> {
      if (!doc.exists()) return;
      ownerName = Models.str(doc.getString("displayName"), ownerName);
      String p = Models.str(doc.getString("phone"));
      if (!p.isEmpty() && txt(etPhone).isEmpty()) etPhone.setText(p);
      String h = Models.str(doc.getString("neighbourhood"));
      if (!h.isEmpty() && actvHood.getText().toString().trim().isEmpty()) actvHood.setText(h, false);
    });

    btnPublish.setOnClickListener(v -> {
      String zone = actvZone.getText().toString().trim();
      String hood = actvHood.getText().toString().trim();
      String timeWindow = txt(etTime), rateStr = txt(etRate), phone = txt(etPhone), notes = txt(etNotes);
      List<String> days = new ArrayList<>();
      for (int id : chipDays.getCheckedChipIds()) {
        Chip c = chipDays.findViewById(id);
        if (c != null) days.add(c.getText().toString());
      }
      if (hood.isEmpty() || timeWindow.isEmpty() || rateStr.isEmpty() || days.isEmpty()) {
        Toast.makeText(this, "Fill neighbourhood, days, time window, and rate.", Toast.LENGTH_SHORT).show();
        return;
      }
      double rate;
      try {
        rate = Double.parseDouble(rateStr);
        if (rate <= 0) throw new NumberFormatException();
      } catch (NumberFormatException e) {
        Toast.makeText(this, "Enter a valid rate above 0.", Toast.LENGTH_SHORT).show();
        return;
      }
      Map<String, Object> doc = new HashMap<>();
      doc.put("ownerUid", user.getUid());
      doc.put("ownerName", ownerName);
      doc.put("type", toggleType.getCheckedButtonId() == R.id.btn_type_request ? "REQUEST" : "OFFER");
      doc.put("zone", zone.isEmpty() ? Models.ZONES[0] : zone);
      doc.put("neighbourhood", hood);
      doc.put("days", String.join(", ", days));
      doc.put("timeWindow", timeWindow);
      doc.put("rate", rate);
      doc.put("rateUnit", toggleUnit.getCheckedButtonId() == R.id.btn_unit_hr ? "hr" : "job");
      doc.put("phone", phone);
      doc.put("notes", notes);
      doc.put("active", true);
      doc.put("createdAt", FieldValue.serverTimestamp());
      btnPublish.setEnabled(false);
      db.collection("listings").add(doc)
        .addOnSuccessListener(ref -> { Toast.makeText(this, "Listing published!", Toast.LENGTH_SHORT).show(); finish(); })
        .addOnFailureListener(e -> { btnPublish.setEnabled(true); Toast.makeText(this, e.getMessage(), Toast.LENGTH_SHORT).show(); });
    });
  }

  private String txt(TextInputEditText et) { return et.getText() != null ? et.getText().toString().trim() : ""; }
}
