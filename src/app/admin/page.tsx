import { AdminPortal } from '@/components/AdminPortal';
import { isAdminAuthenticated } from '@/lib/auth';
import {
  ensureDatabaseSeeded,
  fetchAdminDashboardData,
  formatSupabaseError,
  readSchemaSql,
} from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  let initialState;

  try {
    const seed = await ensureDatabaseSeeded();
    if (seed.setupRequired) {
      initialState = {
        authenticated: false,
        setupRequired: true,
        setupError: seed.setupError,
        schemaSql: seed.schemaSql,
      };
    } else {
      const authed = await isAdminAuthenticated();
      if (!authed) {
        initialState = {
          authenticated: false,
          setupRequired: false,
        };
      } else {
        const dashboard = await fetchAdminDashboardData();
        initialState = {
          authenticated: true,
          setupRequired: false,
          dashboard,
        };
      }
    }
  } catch (error) {
    initialState = {
      authenticated: false,
      setupRequired: true,
      setupError: formatSupabaseError(error),
      schemaSql: await readSchemaSql(),
    };
  }

  return <AdminPortal initialState={initialState} />;
}
