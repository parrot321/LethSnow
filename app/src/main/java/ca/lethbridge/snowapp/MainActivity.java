package ca.lethbridge.snowapp;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.fragment.app.Fragment;
import com.google.android.material.bottomnavigation.BottomNavigationView;

public class MainActivity extends AppCompatActivity {
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    EdgeToEdge.enable(this);
    super.onCreate(savedInstanceState);
    setContentView(R.layout.activity_main);
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.main_root), (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
      v.setPadding(bars.left, bars.top, bars.right, 0);
      return insets;
    });
    BottomNavigationView nav = findViewById(R.id.bottom_nav);
    nav.setOnItemSelectedListener(item -> {
      int id = item.getItemId();
      Fragment f = id == R.id.nav_myposts ? new MyPostsFragment()
        : id == R.id.nav_account ? new AccountFragment() : new BrowseFragment();
      getSupportFragmentManager().beginTransaction().replace(R.id.fragment_container, f).commit();
      return true;
    });
    if (savedInstanceState == null) nav.setSelectedItemId(R.id.nav_browse);
  }
}
