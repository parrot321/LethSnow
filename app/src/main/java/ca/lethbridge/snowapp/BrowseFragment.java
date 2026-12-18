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
import com.google.android.material.chip.ChipGroup;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.firestore.*;
import java.util.*;

public class BrowseFragment extends Fragment {
  private FirebaseFirestore db;
  private ListingAdapter adapter;
  private SwipeRefreshLayout swipe;
  private TextView tvEmpty;
  private ListenerRegistration reg;
  private final List<Models.Listing> allListings = new ArrayList<>();
  private final Map<String, Models.UserRating> ratings = new HashMap<>();
  private int activeFilterId = R.id.chip_zone_all;

  @Nullable @Override
  public View onCreateView(@NonNull LayoutInflater inf, @Nullable ViewGroup c, @Nullable Bundle s) {
    View v = inf.inflate(R.layout.fragment_browse, c, false);
    db = FirebaseFirestore.getInstance();
    swipe = v.findViewById(R.id.swipe_browse);
    tvEmpty = v.findViewById(R.id.tv_browse_empty);
    RecyclerView rv = v.findViewById(R.id.rv_listings);
    rv.setLayoutManager(new LinearLayoutManager(requireContext()));
    adapter = new ListingAdapter(false, null);
    rv.setAdapter(adapter);
    ((ChipGroup) v.findViewById(R.id.chip_group_zone)).setOnCheckedStateChangeListener((g, ids) -> {
      if (!ids.isEmpty()) { activeFilterId = ids.get(0); applyFilter(); }
    });
    v.findViewById(R.id.fab_new_listing).setOnClickListener(btn ->
      startActivity(new Intent(requireContext(), FirebaseAuth.getInstance().getCurrentUser() == null ? AuthActivity.class : CreateListingActivity.class)));
    swipe.setOnRefreshListener(this::refreshRatingsAndApply);
    listenListings();
    refreshRatingsAndApply();
    return v;
  }

  private void listenListings() {
    swipe.setRefreshing(true);
    reg = db.collection("listings").whereEqualTo("active", true).addSnapshotListener((snap, err) -> {
      if (!isAdded()) return;
      swipe.setRefreshing(false);
      if (err != null) { Toast.makeText(getContext(), err.getMessage(), Toast.LENGTH_SHORT).show(); return; }
      if (snap == null) return;
      allListings.clear();
      for (DocumentSnapshot d : snap.getDocuments()) allListings.add(Models.Listing.fromDoc(d));
      allListings.sort(Comparator.comparingLong((Models.Listing l) -> l.createdAtMs).reversed());
      applyFilter();
    });
  }

  private void refreshRatingsAndApply() {
    db.collection("users").get().addOnSuccessListener(snap -> {
      if (!isAdded()) return;
      ratings.clear();
      for (DocumentSnapshot d : snap.getDocuments()) {
        Double avg = d.getDouble("avgRating"); Long cnt = d.getLong("reviewCount");
        ratings.put(d.getId(), new Models.UserRating(avg != null ? avg : 0.0, cnt != null ? cnt : 0L));
      }
      swipe.setRefreshing(false);
      applyFilter();
    }).addOnFailureListener(e -> { if (isAdded()) swipe.setRefreshing(false); });
  }

  private void applyFilter() {
    List<Models.Listing> out = new ArrayList<>();
    for (Models.Listing l : allListings) {
      boolean keep = true;
      if (activeFilterId == R.id.chip_zone_north) keep = l.zone.startsWith("North");
      else if (activeFilterId == R.id.chip_zone_south) keep = l.zone.startsWith("South");
      else if (activeFilterId == R.id.chip_zone_west) keep = l.zone.startsWith("West");
      else if (activeFilterId == R.id.chip_only_offers) keep = "OFFER".equals(l.type);
      else if (activeFilterId == R.id.chip_only_requests) keep = "REQUEST".equals(l.type);
      if (keep) out.add(l);
    }
    adapter.setData(out, ratings);
    tvEmpty.setVisibility(out.isEmpty() ? View.VISIBLE : View.GONE);
  }

  @Override public void onDestroyView() { super.onDestroyView(); if (reg != null) reg.remove(); }
}
