import Navbar from "@/components/Navbar";
import ResearchChat from "@/components/ResearchChat";

export default function ResearchPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-gray-900">Research</h1>
          <p className="text-sm text-gray-500">
            Ask questions about companies, roles, or industries. Tag answers to a specific job to save them there.
          </p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" style={{ minHeight: "520px", display: "flex", flexDirection: "column" }}>
          <ResearchChat />
        </div>
      </main>
    </div>
  );
}
