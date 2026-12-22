import { Heart } from "lucide-react";
import { useEffect } from "react";
import { FILTERS, type FilterId } from "@/lib/filters";
import { usePosts } from "@/lib/posts";

const LOOKS = [
  {
    id: "lb-fedora",
    filterId: "smooth-criminal" as const,
    title: "Smooth Criminal",
    caption: "Porcelain skin, a hard kohl line, and a brim that sits on the head — not floating above it.",
    image: "/lookbook/fedora.jpg",
    alt: "Black fedora under a single spotlight on a dark stage",
  },
  {
    id: "lb-sequin",
    filterId: "billie-jean" as const,
    title: "Billie Jean",
    caption: "Warm bronze and a gold collar that follows the jaw instead of the frame.",
    image: "/lookbook/sequin.jpg",
    alt: "Close-up of antique gold sequins",
  },
  {
    id: "lb-leather",
    filterId: "thriller" as const,
    title: "Thriller",
    caption: "Ashen light and hollow eyes, still glued to the same face mesh.",
    image: "/lookbook/leather.jpg",
    alt: "Red leather jacket on a chair in an empty club",
  },
];

export function Feed({ onTry }: { onTry: (id: FilterId) => void }) {
  const posts = usePosts((s) => s.posts);
  const hydrate = usePosts((s) => s.hydrate);
  const toggleLike = usePosts((s) => s.toggleLike);
  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <div className="safe-top flex flex-col gap-8 px-4 pb-8">
      <header className="flex flex-col gap-2">
        <p className="font-display text-3xl italic text-fg">Lumen</p>
        <span className="h-px w-10 bg-primary" />
        <p className="max-w-sm text-muted">Stage filters that lock to your face, then go up on your feed.</p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-medium tracking-widest text-muted">Lock a look</h2>
        <div className="chiprow -mx-4 flex gap-3 overflow-x-auto px-4">
          {FILTERS.filter((filter) => filter.id !== "bare").map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => onTry(filter.id)}
              className="flex w-28 shrink-0 flex-col gap-2 text-left"
            >
              <span className="grid h-28 place-items-center rounded-full border border-primary bg-surface font-display text-xl text-primary">
                {filter.name.slice(0, 1)}
              </span>
              <span className="text-sm text-fg">{filter.name}</span>
            </button>
          ))}
        </div>
      </section>

      {posts.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-medium tracking-widest text-muted">Your stage</h2>
          {posts.map((post) => (
            <article key={post.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
              <img src={post.image} alt={post.caption || post.filterName} className="aspect-stage w-full object-cover" />
              <div className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-xl">{post.filterName}</h3>
                    {post.caption && <p className="mt-1 text-sm text-muted">{post.caption}</p>}
                  </div>
                  <button
                    type="button"
                    className="grid size-11 place-items-center"
                    aria-label={post.liked ? "Unlike" : "Like"}
                    aria-pressed={post.liked}
                    onClick={() => toggleLike(post.id)}
                  >
                    <Heart size={20} className={post.liked ? "fill-primary text-primary" : "text-muted"} />
                  </button>
                </div>
                <p className="text-xs text-muted tabular-nums">
                  {post.likes} {post.likes === 1 ? "like" : "likes"}
                </p>
              </div>
            </article>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-medium tracking-widest text-muted">Lookbook</h2>
        {LOOKS.map((look) => (
          <article key={look.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
            <img src={look.image} alt={look.alt} className="aspect-stage w-full object-cover" />
            <div className="flex flex-col gap-3 p-4">
              <h3 className="font-display text-2xl">{look.title}</h3>
              <p className="text-sm text-muted">{look.caption}</p>
              <button
                type="button"
                onClick={() => onTry(look.filterId)}
                className="h-12 rounded-full bg-primary text-sm font-medium text-primary-fg"
              >
                Try this lock
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
