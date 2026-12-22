import { Trash2 } from "lucide-react";
import { useEffect } from "react";
import { usePosts } from "@/lib/posts";

export function Profile({ onOpen }: { onOpen: () => void }) {
  const posts = usePosts((s) => s.posts);
  const hydrate = usePosts((s) => s.hydrate);
  const remove = usePosts((s) => s.remove);
  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <div className="safe-top flex flex-col gap-6 px-4 pb-8">
      <header className="flex flex-col gap-2">
        <p className="font-display text-3xl italic">You</p>
        <p className="text-muted">
          {posts.length === 0
            ? "Nothing on your stage yet."
            : `${posts.length} ${posts.length === 1 ? "look" : "looks"} saved on this device.`}
        </p>
      </header>
      {posts.length === 0 ? (
        <button
          type="button"
          onClick={onOpen}
          className="h-12 rounded-full bg-primary text-sm font-medium text-primary-fg"
        >
          Open the camera
        </button>
      ) : (
        <ul className="flex flex-col gap-3">
          {posts.map((post) => (
            <li key={post.id} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3">
              <img src={post.image} alt="" className="size-20 rounded-xl object-cover" />
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg">{post.filterName}</p>
                <p className="truncate text-sm text-muted">{post.caption || "No caption"}</p>
              </div>
              <button
                type="button"
                className="grid size-11 place-items-center text-muted"
                aria-label={`Remove ${post.filterName}`}
                onClick={() => remove(post.id)}
              >
                <Trash2 size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
