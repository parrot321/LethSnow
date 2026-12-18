package ca.lethbridge.snowapp;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;
import java.util.ArrayList;
import java.util.List;

public class ReviewAdapter extends RecyclerView.Adapter<ReviewAdapter.VH> {
  private List<Models.Review> items = new ArrayList<>();
  public void setData(List<Models.Review> items) { this.items = items; notifyDataSetChanged(); }

  @NonNull @Override
  public VH onCreateViewHolder(@NonNull ViewGroup p, int viewType) {
    return new VH(LayoutInflater.from(p.getContext()).inflate(R.layout.item_review, p, false));
  }

  @Override
  public void onBindViewHolder(@NonNull VH h, int pos) {
    Models.Review r = items.get(pos);
    h.author.setText(r.reviewerName);
    h.stars.setText(r.rating + "/5");
    h.date.setText(Models.formatDate(r.createdAt));
    h.comment.setText(r.comment);
  }

  @Override public int getItemCount() { return items.size(); }

  static class VH extends RecyclerView.ViewHolder {
    TextView author, stars, date, comment;
    VH(View v) {
      super(v);
      author = v.findViewById(R.id.tv_rev_author);
      stars = v.findViewById(R.id.tv_rev_stars);
      date = v.findViewById(R.id.tv_rev_date);
      comment = v.findViewById(R.id.tv_rev_comment);
    }
  }
}
