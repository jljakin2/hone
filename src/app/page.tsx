import { Badge } from "@/components/ui/badge";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-4xl font-semibold tracking-tight text-balance">
        Hone
      </h1>
      <p className="max-w-prose text-muted-foreground text-pretty">
        A writing tool for people who want to keep thinking for themselves.
      </p>
      <Badge variant="outline">Not usable yet</Badge>
    </main>
  );
}
