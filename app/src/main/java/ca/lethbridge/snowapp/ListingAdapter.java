package ca.lethbridge.snowapp;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.RecyclerView;
import com.google.android.material.button.MaterialButton;
import java.util.*;

public class ListingAdapter extends RecyclerView.Adapter<ListingAdapter.VH> {
  public interface OwnerActions {
    void onToggleActive(Models.Listing listing);
    void onDelete(Models.Listing listing);
  }
  private final boolean ownerMode;
  private final OwnerActions ownerActions;
  private List<Models.Listing> items = new ArrayList<>();
  private Map<String, Models.UserRating> ratings = new HashMap<>();

  public ListingAdapter(boolean ownerMode, OwnerActions ownerActions) {
    this.ownerMode = ownerMode;
    this.ownerActions = ownerActions;
  }

  public void setData(List<Models.Listing> items, Map<String, Models.UserRating> ratings) {
    this.items = items;
    if (ratings != null) this.ratings = ratings;
    notifyDataSetChanged();
  }

  @NonNull @Override
  public VH onCreateViewHolder(@NonNull ViewGroup p, int viewType) {
    return new VH(LayoutInflater.from(p.getContext()).inflate(R.layout.item_listing, p, false));
  }

  @Override
  public void onBindViewHolder(@NonNull VH h, int pos) {
    Models.Listing l = items.get(pos);
    Context ctx = h.itemView.getContext();
    boolean isOffer = "OFFER".equals(l.type);
    h.badge.setText(isOffer ? "OFFERING" : "NEED HELP");
    h.badge.setBackgroundColor(ContextCompat.getColor(ctx, isOffer ? R.color.offer_badge_bg : R.color.req_badge_bg));
    h.badge.setTextColor(ContextCompat.getColor(ctx, isOffer ? R.color.offer_badge_fg : R.color.req_badge_fg));
    h.pausedTag.setVisibility(l.active ? View.GONE : View.VISIBLE);
    h.price.setText((l.rate == Math.floor(l.rate))
      ? String.format(Locale.CANADA, "$%.0f/%s", l.rate, l.rateUnit)
      : String.format(Locale.CANADA, "$%.2f/%s", l.rate, l.rateUnit));
    h.location.setText(l.neighbourhood + " \u2022 " + l.zone);
    h.when.setText(l.days + "  |  " + l.timeWindow);
    h.notes.setText(l.notes);
    h.notes.setVisibility(l.notes.isEmpty() ? View.GONE : View.VISIBLE);
    h.owner.setText(Models.str(l.ownerName, "Lethbridge Member"));
    Models.UserRating ur = ratings.get(l.ownerUid);
    h.rating.setText(ur != null ? Models.formatRating(ur.avg, ur.count) : "New");

    if (ownerMode) {
      h.browseRow.setVisibility(View.GONE);
      h.ownerRow.setVisibility(View.VISIBLE);
      h.btnToggle.setText(l.active ? "Pause" : "Activate");
      h.btnToggle.setOnClickListener(v -> { if (ownerActions != null) ownerActions.onToggleActive(l); });
      h.btnDelete.setOnClickListener(v -> { if (ownerActions != null) ownerActions.onDelete(l); });
    } else {
      h.browseRow.setVisibility(View.VISIBLE);
      h.ownerRow.setVisibility(View.GONE);
      h.btnProfile.setOnClickListener(v -> {
        Intent i = new Intent(ctx, WorkerProfileActivity.class);
        i.putExtra(WorkerProfileActivity.EXTRA_UID, l.ownerUid);
        i.putExtra(WorkerProfileActivity.EXTRA_NAME, l.ownerName);
        ctx.startActivity(i);
      });
      if (!l.phone.trim().isEmpty()) {
        h.btnContact.setVisibility(View.VISIBLE);
        h.btnContact.setOnClickListener(v -> {
          Intent sms = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + l.phone.trim()));
          sms.putExtra("sms_body", "Hi! Saw your LethSnow listing in " + l.neighbourhood + ".");
          ctx.startActivity(sms);
        });
      } else {
        h.btnContact.setVisibility(View.GONE);
      }
    }
  }

  @Override public int getItemCount() { return items.size(); }

  static class VH extends RecyclerView.ViewHolder {
    TextView badge, pausedTag, price, location, when, notes, owner, rating;
    View browseRow, ownerRow;
    MaterialButton btnProfile, btnContact, btnToggle, btnDelete;
    VH(View v) {
      super(v);
      badge = v.findViewById(R.id.tv_badge_type);
      pausedTag = v.findViewById(R.id.tv_paused_tag);
      price = v.findViewById(R.id.tv_price);
      location = v.findViewById(R.id.tv_location);
      when = v.findViewById(R.id.tv_when);
      notes = v.findViewById(R.id.tv_notes);
      owner = v.findViewById(R.id.tv_owner);
      rating = v.findViewById(R.id.tv_owner_rating);
      browseRow = v.findViewById(R.id.row_browse_actions);
      ownerRow = v.findViewById(R.id.row_owner_actions);
      btnProfile = v.findViewById(R.id.btn_view_profile);
      btnContact = v.findViewById(R.id.btn_contact);
      btnToggle = v.findViewById(R.id.btn_toggle_active);
      btnDelete = v.findViewById(R.id.btn_delete_listing);
    }
  }
}
