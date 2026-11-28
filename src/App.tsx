import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import NewsroomDashboard from './pages/NewsroomDashboard';
import Articles from './pages/Articles';
import ArticleEditor from './pages/ArticleEditor';
import Scheduled from './pages/Scheduled';
import Media from './pages/Media';
import Homepage from './pages/Homepage';
import Ads from './pages/Ads';
import SiteLayout from './pages/site/SiteLayout';
import SiteHome from './pages/site/SiteHome';
import SiteStory from './pages/site/SiteStory';
import SiteSection from './pages/site/SiteSection';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/site" element={<SiteLayout />}>
            <Route index element={<SiteHome />} />
            <Route path="story/:id" element={<SiteStory />} />
            <Route path="section/:slug" element={<SiteSection />} />
          </Route>
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<NewsroomDashboard />} />
            <Route path="articles" element={<Articles />} />
            <Route path="articles/new" element={<ArticleEditor />} />
            <Route path="articles/:id" element={<ArticleEditor />} />
            <Route path="scheduled" element={<Scheduled />} />
            <Route path="breaking" element={<></>} />
            <Route path="comments" element={<></>} />
            <Route path="notifications" element={<></>} />
            <Route path="mail" element={<></>} />
            <Route path="notes" element={<></>} />
            <Route path="reminders" element={<></>} />
            <Route path="interviews" element={<></>} />
            <Route path="automations" element={<></>} />
            <Route path="assignments" element={<></>} />
            <Route path="calendar" element={<></>} />
            <Route path="media" element={<Media />} />
            <Route path="categories" element={<></>} />
            <Route path="tags" element={<></>} />
            <Route path="authors" element={<></>} />
            <Route path="homepage" element={<Homepage />} />
            <Route path="ads" element={<Ads />} />
            <Route path="analytics" element={<></>} />
            <Route path="settings" element={<></>} />
            <Route path="users" element={<></>} />
            <Route path="account" element={<></>} />
          </Route>
          <Route path="*" element={<Navigate to="/site" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
