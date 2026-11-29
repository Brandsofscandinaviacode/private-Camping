import { getGlobalSettings, getUnits, getResourceTypes } from "@/lib/actions";
import { requireAuth } from "@/lib/auth";
import { GeneralSettings, HASettings, MQTTSettings, NotificationSettings, PaymentSettings, AccountingSettings, BookingSettings, GuestPortalSettings } from "@/components/admin/settings-form";
import { CabinHardwareForm } from "@/components/admin/cabin-hardware-form";
import { ChangePasswordForm } from "@/components/admin/change-password-form";
import { SystemStatus } from "@/components/admin/system-status";
import { SettingsTabs } from "@/components/admin/settings-tabs";
import { DanplannerDataPanel } from "@/components/admin/danplanner-data-panel";
import { KioskSettings } from "@/components/admin/kiosk-settings";
import { ResourceTypesManager } from "@/components/admin/resource-types-manager";
import { PageShell, PageHeader } from "@/components/admin/admin-ui";
import { McpSettings } from "@/components/admin/mcp-settings";
import { getMcpSettingsState } from "@/lib/mcp/admin-actions";
import { logger } from "@/lib/logger";
import { unstable_rethrow } from "next/navigation";
import { Home, Settings } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAuth();
  const [settings, units, resourceTypes, mcpState] = await Promise.all([
    getGlobalSettings(),
    getUnits(),
    getResourceTypes(),
    // A missing MCP migration must not take the whole settings page down.
    getMcpSettingsState().catch((e) => {
      unstable_rethrow(e);
      logger.error("mcp", "Kunne ikke indlæse MCP-indstillinger", e);
      return null;
    }),
  ]);

  const sortedUnits = [...units].sort((a, b) => {
    const rtA = resourceTypes.findIndex((rt) => rt.id === a.resourceTypeId);
    const rtB = resourceTypes.findIndex((rt) => rt.id === b.resourceTypeId);
    if (rtA !== rtB) return rtA - rtB;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.name.localeCompare(b.name, "da-DK", { numeric: true });
  });

  const groupedUnits = resourceTypes
    .map((rt) => ({
      id: rt.id,
      name: rt.name,
      icon: rt.icon,
      units: sortedUnits.filter((u) => u.resourceTypeId === rt.id),
    }))
    .filter((g) => g.units.length > 0);

  const uncategorized = sortedUnits.filter((u) => !u.resourceTypeId);

  const hardwareContent = (
    <div className="space-y-8">
      <ResourceTypesManager initialTypes={resourceTypes.map((rt) => ({
        id: rt.id, name: rt.name, icon: rt.icon, sortOrder: rt.sortOrder,
        defaultUnitType: rt.defaultUnitType, externalId: rt.externalId,
        externalProvider: rt.externalProvider, _count: rt._count,
      }))} />

      <div>
        <h2 className="text-lg font-semibold mb-1">Hardware per enhed</h2>
        <p className="text-sm text-muted-foreground mb-5">
          Konfigurér sensorer og enheder fra Home Assistant. Hver enhed har sine egne entity IDs.
        </p>
        {units.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">
            Ingen enheder oprettet endnu. Tilføj enheder fra dashboard.
          </p>
        ) : (
          <div className="space-y-6">
            {groupedUnits.map((group) => (
              <div key={group.id}>
                <div className="flex items-center gap-2 mb-2">
                  <Home className="h-4 w-4 text-muted-foreground" />
                  <h3 className="text-sm font-medium text-muted-foreground">{group.name}</h3>
                </div>
                <div className="space-y-2">
                  {group.units.map((unit) => (
                    <CabinHardwareForm key={unit.id} cabin={{ id: unit.id, name: unit.name, type: unit.type }} hardware={unit.hardware} />
                  ))}
                </div>
              </div>
            ))}
            {uncategorized.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <h3 className="text-sm font-medium text-muted-foreground">Ukategoriseret</h3>
                </div>
                <div className="space-y-2">
                  {uncategorized.map((unit) => (
                    <CabinHardwareForm key={unit.id} cabin={{ id: unit.id, name: unit.name, type: unit.type }} hardware={unit.hardware} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  const systemContent = (
    <div className="space-y-6">
      <SystemStatus />
      <div className="border-t border-border" />
      <ChangePasswordForm />
    </div>
  );

  return (
    <PageShell width="4xl">
      <PageHeader
        title="Indstillinger"
        icon={Settings}
        subtitle="Konfigurér priser, Home Assistant, notifikationer og hardware."
      />

      <SettingsTabs>
        {{
          general: <GeneralSettings settings={settings} />,
          ha: <HASettings settings={settings} />,
          mqtt: <MQTTSettings settings={settings} />,
          notifications: <NotificationSettings settings={settings} />,
          payment: <PaymentSettings settings={settings} />,
          accounting: <AccountingSettings settings={settings} />,
          booking: (
            <div className="space-y-6">
              <BookingSettings settings={settings} resourceTypes={resourceTypes.map((rt) => ({ id: rt.id, name: rt.name, externalId: rt.externalId, externalProvider: rt.externalProvider }))} />
              <DanplannerDataPanel />
              <KioskSettings />
            </div>
          ),
          guest: <GuestPortalSettings settings={settings} />,
          hardware: hardwareContent,
          mcp: <McpSettings state={mcpState} />,
          system: systemContent,
        }}
      </SettingsTabs>
    </PageShell>
  );
}
