"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState, ErrorState, Page, Skeleton } from "@/components/common/page";
import { DeveloperFormDialog } from "@/components/developers/developer-form-dialog";
import { InterviewHistory } from "@/components/developers/interview-history";
import { ProfileHeader, ProfileInsights, StatTiles } from "@/components/developers/profile-sections";
import { canReview, useAuth } from "@/lib/auth";
import { useCrumbs } from "@/lib/crumbs";
import { ApiError } from "@/lib/api";
import { useDeveloper } from "@/lib/queries";

function Profile() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const user = useAuth((s) => s.user);
  const dev = useDeveloper(id);
  const [editOpen, setEditOpen] = useState(false);

  useCrumbs(dev.data ? [{ label: "Developers", href: "/developers" }, { label: dev.data.name }] : undefined);

  if (dev.isError) {
    const notFound = dev.error instanceof ApiError && dev.error.status === 404;
    return (
      <Page>
        {notFound ? (
          <EmptyState icon={TriangleAlert} title="Developer not found" description="The profile may have been removed, or the link is incorrect." action={<Link href="/developers" className={buttonVariants()}>Back to developers</Link>} />
        ) : (
          <ErrorState error={dev.error} onRetry={() => dev.refetch()} />
        )}
      </Page>
    );
  }
  if (!dev.data) {
    return (
      <Page className="space-y-5">
        <div className="surface flex gap-5 p-6">
          <Skeleton className="size-[84px] shrink-0 rounded-full" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-7 w-1/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
        </div>
        <Skeleton className="h-64 rounded-2xl" />
      </Page>
    );
  }

  const d = dev.data;
  const canEdit = canReview(user?.role) || user?.developer_id === d.id;
  const pickCompany = (cid: string) => {
    const p = new URLSearchParams(sp.toString());
    p.delete("attempt");
    p.delete("round");
    p.set("company", cid);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    setTimeout(() => document.getElementById("history")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };

  return (
    <Page className="space-y-6">
      <ProfileHeader dev={d} canEdit={canEdit} onEdit={() => setEditOpen(true)} />
      <StatTiles dev={d} />
      <ProfileInsights dev={d} selectedCompany={sp.get("company")} onPickCompany={pickCompany} />
      <InterviewHistory developerId={d.id} />
      {canEdit && <DeveloperFormDialog developer={d} open={editOpen} onOpenChange={setEditOpen} />}
    </Page>
  );
}

export default function DeveloperProfilePage() {
  return (
    <Suspense fallback={<Page><Skeleton className="h-64 rounded-2xl" /></Page>}>
      <Profile />
    </Suspense>
  );
}
