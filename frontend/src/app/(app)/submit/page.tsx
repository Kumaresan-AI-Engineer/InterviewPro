"use client";

import { useState } from "react";
import { FilePlus2, History } from "lucide-react";
import { Page, PageHeader } from "@/components/common/page";
import { Segmented } from "@/components/common/controls";
import { SubmitWizard } from "@/components/submit/wizard";
import { MySubmissions } from "@/components/submit/my-submissions";
import { useMySubmissions } from "@/lib/queries-submit";

export default function SubmitPage() {
  const [tab, setTab] = useState<"new" | "mine">("new");
  const mine = useMySubmissions();
  return (
    <Page>
      <PageHeader
        eyebrow="Contribute"
        title="Submit an interview"
        description="Turn a ChatGPT conversation about a client interview into structured, reviewed questions the whole organisation can learn from."
        actions={
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "new", label: "New submission", icon: FilePlus2 },
              { value: "mine", label: `My submissions${mine.data ? ` (${mine.data.items.length})` : ""}`, icon: History },
            ]}
          />
        }
      />
      {tab === "new" ? <SubmitWizard /> : <MySubmissions onNew={() => setTab("new")} />}
    </Page>
  );
}
