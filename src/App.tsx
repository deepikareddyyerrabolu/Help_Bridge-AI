import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AppProvider } from './context/AppContext';
import { AboutPage } from './pages/AboutPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { AssessmentPage } from './pages/AssessmentPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ComplaintsPage } from './pages/ComplaintsPage';
import { ContactPage } from './pages/ContactPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentChecklistPage } from './pages/DocumentChecklistPage';
import { ExploreNearbyServicesPage } from './pages/ExploreNearbyServicesPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ForgotPasswordVerifyPage } from './pages/ForgotPasswordVerifyPage';
import { GovernmentSchemesPage } from './pages/GovernmentSchemesPage';
import { HelpFaqPage, PrivacySafetyPage } from './pages/HelpPrivacyPages';
import { HomePage } from './pages/HomePage';
import { InsightsPage } from './pages/InsightsPage';
import { LoginPage } from './pages/LoginPage';
import { NearbyHelpPage } from './pages/NearbyHelpPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OrganisationDashboardPage } from './pages/OrganisationDashboardPage';
import { OrganisationsPage } from './pages/OrganisationsPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { TrackingPage } from './pages/TrackingPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { VolunteerConnectPage } from './pages/VolunteerConnectPage';
import { WelfareNavigatorPage } from './pages/WelfareNavigatorPage';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route
              path="/forgot-password/verify"
              element={<ForgotPasswordVerifyPage />}
            />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/ai-assistant" element={<AiAssistantPage />} />
            <Route path="/assessment" element={<AssessmentPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/nearby-help" element={<NearbyHelpPage />} />
            <Route
              path="/explore-services"
              element={<ExploreNearbyServicesPage />}
            />
            <Route path="/organisations" element={<OrganisationsPage />} />
            <Route
              path="/government-schemes"
              element={<GovernmentSchemesPage />}
            />
            <Route
              path="/welfare-navigator"
              element={<WelfareNavigatorPage />}
            />
            <Route
              path="/document-checklist"
              element={<DocumentChecklistPage />}
            />
            <Route path="/recommendations" element={<RecommendationsPage />} />
            <Route path="/tracking" element={<TrackingPage />} />
            <Route path="/track-request" element={<TrackingPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/appointments" element={<AppointmentsPage />} />
            <Route path="/complaints" element={<ComplaintsPage />} />
            <Route path="/volunteers" element={<VolunteerConnectPage />} />
            <Route path="/feedback" element={<FeedbackPage />} />
            <Route path="/help" element={<HelpFaqPage />} />
            <Route path="/privacy" element={<PrivacySafetyPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/organisation" element={<OrganisationDashboardPage />} />
            <Route path="/insights" element={<InsightsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AppProvider>
  );
}
