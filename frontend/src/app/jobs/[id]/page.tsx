import Navbar from "@/components/Navbar";
import JobDetail from "@/components/JobDetail";

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <JobDetail jobId={id} />
      </main>
    </div>
  );
}
