import { createFileRoute } from "@tanstack/react-router";
import { Studio } from "@/components/studio";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main className="mx-auto flex h-dvh w-full max-w-lg flex-col overflow-hidden bg-bg text-fg">
      <Studio />
    </main>
  );
}
