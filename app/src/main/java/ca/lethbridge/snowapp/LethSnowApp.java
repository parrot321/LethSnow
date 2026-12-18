package ca.lethbridge.snowapp;
import android.app.Application;
import com.google.android.material.color.DynamicColors;
public class LethSnowApp extends Application {
  @Override
  public void onCreate() {
    super.onCreate();
    DynamicColors.applyToActivitiesIfAvailable(this);
  }
}
