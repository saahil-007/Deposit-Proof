import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 space-y-3">
          <div className="h-4 w-32 rounded bg-[#D8DEE8]/70 animate-pulse" />
          <div className="h-3 w-full rounded bg-[#F5F7FA] animate-pulse" />
          <div className="h-3 w-3/4 rounded bg-[#F5F7FA] animate-pulse" />
        </div>
      </div>
    );
  }

  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  return <>{children}</>;
}
