import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { CreateFlatPage } from './pages/CreateFlatPage';
import { FlatOverviewPage } from './pages/FlatOverviewPage';
import { FlatsDashboardPage } from './pages/FlatsDashboardPage';
import { InspectionPage } from './pages/InspectionPage';
import { JoinInvitePage } from './pages/JoinInvitePage';
import { LandingPage } from './pages/LandingPage';
import { LedgerExplorerPage } from './pages/LedgerExplorerPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PublicVerifyPage } from './pages/PublicVerifyPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportPage } from './pages/ReportPage';
import { SampleReportsPage } from './pages/SampleReportsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/join/:token" element={<JoinInvitePage />} />
            <Route path="/sample-reports" element={<SampleReportsPage />} />
            <Route path="/sample-reports/:token" element={<SampleReportsPage />} />
            <Route path="/verify/:shareToken" element={<PublicVerifyPage />} />

            <Route
              path="/flats"
              element={
                <ProtectedRoute>
                  <FlatsDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/flats/new"
              element={
                <ProtectedRoute>
                  <CreateFlatPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/flats/:id"
              element={
                <ProtectedRoute>
                  <FlatOverviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/flats/:id/inspection/:phase"
              element={
                <ProtectedRoute>
                  <InspectionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/flats/:id/ledger"
              element={
                <ProtectedRoute>
                  <LedgerExplorerPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/flats/:id/report"
              element={
                <ProtectedRoute>
                  <ReportPage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
