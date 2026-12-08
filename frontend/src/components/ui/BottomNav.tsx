import { cn } from "@/lib/utils";

interface BottomNavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  showWater?: boolean;
  showDialysis?: boolean;
}

const baseNavItems = [
  { id: "overview", label: "Home", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" },
  { id: "readings", label: "Vitals", icon: "M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" },
  { id: "water", label: "Water", icon: "M12 3.5c-3.5 4.5-6 7.7-6 10.5a6 6 0 0012 0c0-2.8-2.5-6-6-10.5z" },
  { id: "dialysis", label: "Dialysis", icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" },
  { id: "documents", label: "Records", icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" },
  { id: "insights", label: "Insights", icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" },
];

export const BottomNav = ({ activeTab, onTabChange, showWater = false, showDialysis = false }: BottomNavProps) => {
  const navItems = baseNavItems.filter((item) => {
    if (item.id === "water") return showWater;
    if (item.id === "dialysis") return showDialysis;
    return true;
  });
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 safe-area-bottom">
      <div className="glass-surface-xl bg-surface mx-2 mb-2 px-2 py-1.5 flex items-center justify-around">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 p-1.5 rounded-glass-sm transition-all duration-200 min-w-[56px] relative",
                isActive ? "text-teal-600" : "text-slate-400"
              )}
            >
              <div className={cn(
                "p-1.5 rounded-lg transition-all duration-200 relative",
                isActive ? "bg-glass-tint-hover" : ""
              )}>
                {isActive && (
                  <span className="absolute inset-0 rounded-lg animate-tab-morph bg-teal-500/10" />
                )}
                <svg className="w-5 h-5 relative" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={isActive ? 2.5 : 1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                </svg>
              </div>
              <span className={cn(
                "text-[10px] font-semibold leading-none",
                isActive ? "text-teal-600" : "text-slate-400"
              )}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
