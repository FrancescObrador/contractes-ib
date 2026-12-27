import StatCard from "@/components/ui/StatCard";
import type { fetchCompetition } from "@/lib/api";
import { formatNumber } from "@/lib/utils";

const MIN_CONTRACTS = 10; // below this a percentage says little

const decimal = (n: number) => n.toLocaleString("ca-ES", { maximumFractionDigits: 1 });

export default function CompetitionCard({
  data: { own, overall },
  compact,
}: {
  data: Awaited<ReturnType<typeof fetchCompetition>>;
  compact?: boolean;
}) {
  if (own.contracts < MIN_CONTRACTS) return null;
  const share = (c: typeof own) => `${decimal((c.singleOffer / c.contracts) * 100)}%`;
  return (
    <StatCard
      title="Procediments oberts amb una sola oferta"
      titleTooltip="Només procediments oberts amb ofertes publicades. Una sola oferta no implica cap irregularitat."
      value={share(own)}
      subtitle={`${formatNumber(own.singleOffer)} de ${formatNumber(own.contracts)} contractes. Mitjana del conjunt: ${share(overall)}. Ofertes per contracte: ${decimal(own.avgOffers)} (conjunt: ${decimal(overall.avgOffers)}).`}
      compact={compact}
    />
  );
}
