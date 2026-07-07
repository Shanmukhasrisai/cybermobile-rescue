import { createFileRoute, Link, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/assessments")({
  component: AssessmentsLayout,
});

function AssessmentsLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="grid h-9 w-9 place-items-center rounded-md bg-primary/15 text-primary ring-1 ring-primary/40"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
              >
                <path d="M12 2 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-4Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </Link>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">CyberMobilePenTest</h1>
              <p className="text-xs text-muted-foreground">Assessment Workflow</p>
            </div>
          </div>
          <nav className="flex gap-6 text-sm text-muted-foreground">
            <Link to="/" className="hover:text-foreground">
              Dashboard
            </Link>
            <Link to="/apk" className="hover:text-foreground">
              APK Analysis
            </Link>
            <Link to="/ipa" className="hover:text-foreground">
              IPA Analysis
            </Link>
            <Link to="/dynamic" className="hover:text-foreground">
              Dynamic Testing
            </Link>
            <Link to="/projects" className="hover:text-foreground">
              Projects
            </Link>
            <Link
              to="/assessments"
              className="hover:text-foreground"
              activeProps={{ className: "text-foreground font-medium" }}
              activeOptions={{ exact: true }}
            >
              Assessments
            </Link>
            <Link to="/threat-intel" className="hover:text-foreground">
              Threat Intel
            </Link>
          </nav>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
