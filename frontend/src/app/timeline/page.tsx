import Navbar from "@/components/Navbar";
import TimelinePage from "./TimelinePage";

export default function Page() {
  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="mx-auto max-w-screen-2xl px-4 py-8">
        <TimelinePage />
      </main>
    </div>
  );
}
