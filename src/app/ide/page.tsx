import type { Metadata } from "next";
import { CloudStudio } from "@/components/ide/CloudStudio";

export const metadata: Metadata = {
  title: "Cloud Studio",
  description: "Write Python, C++ and Java in the browser. Your files are saved in this browser, and runs go to the execution service once it is enabled.",
};

export default function CloudStudioPage() {
  return (
    <div className="page-wide space-y-4">
      <header className="space-y-1">
        <p className="chip chip-brand w-fit">Cloud Studio</p>
        <h1 className="text-2xl font-extrabold tracking-tight">Write, test, and run solutions</h1>
        <p className="max-w-2xl text-sm text-soft">
          Practice input and output in Python, C++ or Java. Your files save in this browser. Running code needs the execution service to be turned on for this server.
        </p>
      </header>
      <CloudStudio />
    </div>
  );
}
