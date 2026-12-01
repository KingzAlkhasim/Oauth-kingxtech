import DashboardShell from '../components/DashboardShell';
import KXpertDrawer from '../components/KXpertDrawer';
import { useHideGlobalKXpert } from '../components/KXpertHost';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';

/** K-XpertAI on its own page: the full chat inline, so it does not need the floating drawer. */
export default function KXpertPage() {
  useSeo({ title: 'K-XpertAI, KingxTech', noindex: true });
  useRequireAuth();
  useHideGlobalKXpert(true);
  return (
    <DashboardShell>
      <h1 className="font-display text-2xl font-semibold mb-1">K-XpertAI</h1>
      <p className="text-kxmist text-sm mb-6">Describe what you want to build and K-XpertAI writes it for you.</p>
      <KXpertDrawer embedded />
    </DashboardShell>
  );
}
