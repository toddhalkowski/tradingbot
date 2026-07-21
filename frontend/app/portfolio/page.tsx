import { PortfolioLiveView } from "@/components/portfolio/PortfolioLiveView";
import { api } from "@/lib/api/client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function PortfolioPage() {
  const [portfolio, coins] = await Promise.all([
    api.portfolio(),
    api.coins()
  ]);

  const merged = {
    ...portfolio,
    allocation: portfolio.allocation.length > 0 ? portfolio.allocation : portfolio.holdings.map((holding) => {
      const coin = portfolio.coins.find((item) => item.id === holding.coinId);
      return {
        label: coin?.symbol ?? "Unknown",
        value: holding.amount * holding.currentPrice
      };
    })
  };

  return <PortfolioLiveView initialData={merged} initialMarketCoins={coins.length > 0 ? coins : portfolio.coins} />;
}
