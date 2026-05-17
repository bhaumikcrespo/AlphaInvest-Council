import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";

import Dashboard from "@/pages/dashboard";
import Evaluation from "@/pages/evaluation/index";
import Phase from "@/pages/evaluation/phase";
import Transcript from "@/pages/evaluation/transcript";
import Knowledge from "@/pages/knowledge";
import Settings from "@/pages/settings";
import { Sidebar } from "@/components/layout/sidebar";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Don't re-fetch completed evaluation data on every window focus event.
      // Queries with an active refetchInterval (running pipelines) poll independently.
      refetchOnWindowFocus: false,
      // Treat fetched data as fresh for 30 seconds before allowing a background refetch.
      staleTime: 30_000,
    },
  },
});

function Router() {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar />
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/evaluate/:symbol" component={Evaluation} />
          <Route path="/evaluate/:symbol/phases/:phase" component={Phase} />
          <Route path="/evaluate/:symbol/transcript" component={Transcript} />
          <Route path="/knowledge/:symbol" component={Knowledge} />
          <Route path="/settings" component={Settings} />
          <Route component={NotFound} />
        </Switch>
      </main>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
