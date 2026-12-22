import { create } from "zustand";
import type { FilterId } from "@/lib/filters";

export type Post = {
  id: string;
  image: string;
  filterId: FilterId;
  filterName: string;
  caption: string;
  createdAt: number;
  likes: number;
  liked: boolean;
};

const KEY = "lumen.posts.v1";

function load(): Post[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Post[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(posts: Post[]) {
  let next = posts;
  while (next.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    } catch {
      next = next.slice(0, -1);
    }
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore quota */
  }
  return [];
}

type State = {
  posts: Post[];
  ready: boolean;
  hydrate: () => void;
  add: (post: Omit<Post, "likes" | "liked" | "id" | "createdAt"> & { caption: string }) => void;
  toggleLike: (id: string) => void;
  remove: (id: string) => void;
};

export const usePosts = create<State>((set, get) => ({
  posts: [],
  ready: false,
  hydrate() {
    if (get().ready) return;
    set({ posts: load(), ready: true });
  },
  add(input) {
    const existing = get().ready ? get().posts : load();
    const post: Post = {
      id: crypto.randomUUID(),
      image: input.image,
      filterId: input.filterId,
      filterName: input.filterName,
      caption: input.caption.trim(),
      createdAt: Date.now(),
      likes: 0,
      liked: false,
    };
    const posts = persist([post, ...existing]).slice(0, 8);
    const saved = persist(posts);
    set({ posts: saved, ready: true });
  },
  toggleLike(id) {
    const posts = (get().ready ? get().posts : load()).map((post) => {
      if (post.id !== id) return post;
      const liked = !post.liked;
      return { ...post, liked, likes: Math.max(0, post.likes + (liked ? 1 : -1)) };
    });
    set({ posts: persist(posts), ready: true });
  },
  remove(id) {
    const posts = (get().ready ? get().posts : load()).filter((post) => post.id !== id);
    set({ posts: persist(posts), ready: true });
  },
}));
