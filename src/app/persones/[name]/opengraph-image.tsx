import { ImageResponse } from "next/og";
import { SITE_NAME, isPersonPagesEnabled } from "@/config/constants";
import { loadPersonProfile, getPersonAwardeeTargets } from "@/lib/borme";
import { fetchContractsByAwardeesSummary } from "@/lib/api";
import { safeDecodeURIComponent } from "@/lib/request-utils";
import { formatCompactNumber, formatNumber } from "@/lib/utils";
import { formatPersonDisplayName } from "@/lib/person-utils";

export const revalidate = 21600;
export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

const IMAGE_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "public, max-age=21600, s-maxage=21600, stale-while-revalidate=86400",
};

const ERROR_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "no-store",
};

interface Props {
  params: Promise<{ name: string }> | { name: string };
}

export default async function Image({ params }: Props) {
  if (!isPersonPagesEnabled()) {
    return new Response("Not Found", { status: 404, headers: ERROR_HEADERS });
  }

  const { name } = await Promise.resolve(params);
  const decodedName = safeDecodeURIComponent(name);
  if (!decodedName) {
    return new Response("Bad Request", { status: 400, headers: ERROR_HEADERS });
  }
  const profile = await loadPersonProfile(decodedName);
  if (!profile) {
    return new Response("Not Found", { status: 404, headers: ERROR_HEADERS });
  }

  const rawDisplayName = formatPersonDisplayName(profile.person_name);
  const displayName = rawDisplayName.length > 60 ? `${rawDisplayName.slice(0, 57)}...` : rawDisplayName;
  const numCompanies = profile.num_companies || 0;

  const targets = getPersonAwardeeTargets(profile);
  const contractsSummary =
    targets.nifs.length > 0
      ? await fetchContractsByAwardeesSummary({ nifs: targets.nifs })
      : { total: 0, totalAmount: 0 };

  const stats = [
    { value: formatNumber(numCompanies), label: "Empreses vinculades" },
    { value: formatNumber(contractsSummary.total), label: "Contractes vinculats" },
    { value: formatCompactNumber(contractsSummary.totalAmount), label: "Import total" },
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "linear-gradient(135deg, #EEF2FF 0%, #FFFFFF 50%, #F0F9FF 100%)",
          padding: "32px",
          fontFamily:
            "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            background: "#ffffff",
            borderRadius: 24,
            padding: "48px",
            justifyContent: "space-between",
            boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                fontSize: 18,
                color: "#6366F1",
                fontWeight: 600,
                letterSpacing: "0.05em",
                textTransform: "uppercase",
              }}
            >
              Perfil societari
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 52,
                fontWeight: 700,
                lineHeight: 1.1,
                color: "#111827",
              }}
            >
              {displayName}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 20,
                color: "#9CA3AF",
                fontWeight: 500,
              }}
            >
              Vinculacions legals i contractació pública a les Illes Balears
            </div>
          </div>

          <div style={{ display: "flex", gap: 20 }}>
            {stats.map((stat) => (
              <div
                key={stat.label}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  background: "#F9FAFB",
                  border: "2px solid #E0E7FF",
                  borderRadius: 16,
                  padding: "24px 32px",
                  flex: 1,
                }}
              >
                <div style={{ display: "flex", fontSize: 18, color: "#6B7280", fontWeight: 500 }}>
                  {stat.label}
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: 44,
                    fontWeight: 700,
                    color: "#4F46E5",
                  }}
                >
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  background: "#22C55E",
                }}
              />
              <div style={{ display: "flex", fontSize: 16, color: "#6B7280" }}>
                Dades obertes · BORME + Contractació pública
              </div>
            </div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#111827" }}>
              {SITE_NAME}
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size, headers: IMAGE_HEADERS }
  );
}
