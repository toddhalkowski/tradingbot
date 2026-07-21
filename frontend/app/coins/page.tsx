import { CoinsScreenerPage } from "@/components/coins/CoinsScreenerPage";
import { api } from "@/lib/api/client";

export default async function CoinsPage() {
  const coins = await api.coins();
  const renderedAt = coins.reduce((latest, coin) => {
    const timestamp = new Date(coin.updatedAt).getTime();
    return Number.isNaN(timestamp) ? latest : Math.max(latest, timestamp);
  }, 0);

  return <CoinsScreenerPage coins={coins} renderedAt={renderedAt} />;
}
