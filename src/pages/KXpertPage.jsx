import DashboardShell from '../components/DashboardShell';
import KXpertDrawer from '../components/KXpertDrawer';
import { useHideGlobalKXpert } from '../components/KXpertHost';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';

/** Kole on its own page: the full chat inline, so it does not need the floating drawer. */
export default function KXpertPage() {
  useSeo({ title: 'Kole, KingxTech', noindex: true });
  useRequireAuth();
  useHideGlobalKXpert(true);
  return (
    <DashboardShell bare>
      <KXpertDrawer embedded />
    </DashboardShell>
  );
}
