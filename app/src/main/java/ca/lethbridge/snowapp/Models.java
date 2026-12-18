package ca.lethbridge.snowapp;
import com.google.firebase.Timestamp;
import com.google.firebase.firestore.DocumentSnapshot;
import java.text.SimpleDateFormat;
import java.util.Locale;

public class Models {
  public static final String[] ZONES = {"North Lethbridge", "South Lethbridge", "West Lethbridge"};
  public static final String[] NEIGHBOURHOODS = {
    "Legacy Ridge", "Uplands", "BlackWolf", "Park Meadows", "Staffordville",
    "Westminster", "Senator Buchanan", "St. Edwards", "Winston Churchill", "Hardieville",
    "Downtown", "Henderson", "Fairmont Park", "Chinook Heights", "Fleetwood",
    "Copperwood", "Heritage Heights", "Benton Crossing", "West Highlands"
  };

  public static String formatDate(Timestamp ts) {
    return ts == null ? "Just now" : new SimpleDateFormat("MMM d, yyyy", Locale.CANADA).format(ts.toDate());
  }

  public static String formatRating(double avg, long count) {
    return count <= 0 ? "New" : String.format(Locale.CANADA, "%.1f (%d)", avg, count);
  }

  public static class UserRating {
    public final double avg;
    public final long count;
    public UserRating(double avg, long count) { this.avg = avg; this.count = count; }
  }

  public static class Listing {
    public String id, ownerUid, ownerName, type, zone, neighbourhood, days, timeWindow, rateUnit, notes, phone;
    public double rate;
    public boolean active;
    public long createdAtMs;

    public static Listing fromDoc(DocumentSnapshot d) {
      Listing l = new Listing();
      l.id = d.getId();
      l.ownerUid = str(d.getString("ownerUid"));
      l.ownerName = str(d.getString("ownerName"));
      l.type = str(d.getString("type"), "OFFER");
      l.zone = str(d.getString("zone"));
      l.neighbourhood = str(d.getString("neighbourhood"));
      l.days = str(d.getString("days"));
      l.timeWindow = str(d.getString("timeWindow"));
      Double r = d.getDouble("rate");
      l.rate = r != null ? r : 0.0;
      l.rateUnit = str(d.getString("rateUnit"), "job");
      l.notes = str(d.getString("notes"));
      l.phone = str(d.getString("phone"));
      Boolean a = d.getBoolean("active");
      l.active = a == null || a;
      Timestamp ts = d.getTimestamp("createdAt");
      l.createdAtMs = ts != null ? ts.toDate().getTime() : 0L;
      return l;
    }
  }

  public static class Review {
    public String id, targetUid, reviewerUid, reviewerName, comment;
    public long rating, createdAtMs;
    public Timestamp createdAt;

    public static Review fromDoc(DocumentSnapshot d) {
      Review r = new Review();
      r.id = d.getId();
      r.targetUid = str(d.getString("targetUid"));
      r.reviewerUid = str(d.getString("reviewerUid"));
      r.reviewerName = str(d.getString("reviewerName"), "Member");
      Long stars = d.getLong("rating");
      r.rating = stars != null ? stars : 0L;
      r.comment = str(d.getString("comment"));
      r.createdAt = d.getTimestamp("createdAt");
      r.createdAtMs = r.createdAt != null ? r.createdAt.toDate().getTime() : 0L;
      return r;
    }
  }

  public static String str(String s) { return s != null ? s : ""; }
  public static String str(String s, String fb) { return (s != null && !s.trim().isEmpty()) ? s : fb; }
}
