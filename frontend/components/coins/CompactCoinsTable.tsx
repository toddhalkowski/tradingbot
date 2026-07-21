"use client";

import { ArrowDownWideNarrow } from "lucide-react";
import { CompactTable } from "@/components/ui/compact-table";
import { cn } from "@/lib/utils/cn";
import { CoinTableRow } from "./CoinTableRow";
import type { CoinSort, ScreenerCoin } from "./coin-types";

const headers: Array<{
  label: string;
  align?: "left" | "right";
  sort?: CoinSort;
  className?: string;
}> = [
  { label: "Token", align: "left", className: "min-w-[300px]" },
  { label: "Age", align: "right", sort: "Age" },
  { label: "Txns", align: "right", sort: "Txns" },
  { label: "Volume", align: "right", sort: "Volume" },
  { label: "Liq", align: "right", sort: "Liquidity" },
  { label: "MCap", align: "right", sort: "Market Cap" },
  { label: "5M", align: "right", sort: "5M Change" },
  { label: "1H", align: "right", sort: "1H Change" },
  { label: "6H", align: "right" },
  { label: "24H", align: "right" },
  { label: "Signal", align: "right", sort: "Signal Score" },
  { label: "Risk", align: "right" },
  { label: "", align: "right" }
];

export function CompactCoinsTable({
  coins,
  sort,
  onSortChange,
  nowMs
}: {
  coins: ScreenerCoin[];
  sort: CoinSort;
  onSortChange: (sort: CoinSort) => void;
  nowMs: number;
}) {
  return (
    <CompactTable>
      <table className="w-full table-auto border-collapse text-left lg:min-w-[1120px]">
        <thead className="sticky top-0 z-10 hidden border-b border-cyan-300/10 bg-slate-950/95 backdrop-blur lg:table-header-group">
          <tr>
            {headers.map((header) => {
              const isActive = header.sort === sort;
              return (
                <th
                  key={header.label || "action"}
                  className={cn(
                    "px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500",
                    header.align === "right" && "text-right",
                    header.className
                  )}
                >
                  {header.sort ? (
                    <button
                      type="button"
                      onClick={() => onSortChange(header.sort as CoinSort)}
                      className={cn(
                        "inline-flex items-center gap-1 transition hover:text-cyan-100",
                        header.align === "right" && "justify-end",
                        isActive && "text-cyan-200"
                      )}
                    >
                      {header.label}
                      <ArrowDownWideNarrow className={cn("h-3 w-3", !isActive && "opacity-40")} />
                    </button>
                  ) : (
                    header.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {coins.length > 0 ? (
            coins.map((coin) => <CoinTableRow key={coin.id} coin={coin} nowMs={nowMs} />)
          ) : (
            <tr>
              <td colSpan={headers.length} className="px-4 py-16 text-center">
                <p className="text-sm font-semibold text-white">No tokens match this screener view.</p>
                <p className="mt-2 text-xs text-slate-500">Try a different filter, sort option, or search term.</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </CompactTable>
  );
}
