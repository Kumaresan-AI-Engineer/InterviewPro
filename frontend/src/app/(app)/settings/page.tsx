"use client";

import { useState } from "react";
import { Cpu, Lock, Palette, UserRound, Users } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Page, PageHeader, Skeleton } from "@/components/common/page";
import { ProfileTab } from "@/components/settings/profile-tab";
import { AppearanceTab } from "@/components/settings/appearance-tab";
import { WorkspaceTab } from "@/components/settings/workspace-tab";
import { MembersTab } from "@/components/settings/members-tab";
import { SecurityTab } from "@/components/settings/security-tab";
import { isAdmin, useAuth } from "@/lib/auth";

export default function SettingsPage() {
  const user = useAuth((s) => s.user);
  const [tab, setTab] = useState("profile");
  const admin = isAdmin(user?.role);

  const tabs = [
    { value: "profile", label: "Profile", icon: UserRound },
    { value: "appearance", label: "Appearance", icon: Palette },
    { value: "workspace", label: "Workspace & AI", icon: Cpu },
    ...(admin ? [{ value: "members", label: "Members", icon: Users }] : []),
    { value: "security", label: "Security & data", icon: Lock },
  ];

  return (
    <Page>
      <PageHeader eyebrow="Workspace" title="Settings" description="Manage your profile, how the portal looks, and see how this workspace is configured." />
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-6">
        <div className="-mx-4 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0">
          <TabsList variant="line" className="h-10 w-max gap-1 border-b sm:w-full sm:justify-start">
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="h-10 flex-none gap-2 px-3 text-sm after:-bottom-px">
                <t.icon className="size-4" /> {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="profile">{user ? <ProfileTab key={user.id + user.name + (user.designation ?? "")} user={user} /> : <Skeleton className="h-72 w-full rounded-2xl" />}</TabsContent>
        <TabsContent value="appearance"><AppearanceTab /></TabsContent>
        <TabsContent value="workspace"><WorkspaceTab /></TabsContent>
        {admin && user && <TabsContent value="members"><MembersTab selfId={user.id} /></TabsContent>}
        <TabsContent value="security"><SecurityTab /></TabsContent>
      </Tabs>
    </Page>
  );
}
