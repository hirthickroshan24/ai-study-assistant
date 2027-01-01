import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import BookmarksPage from './pages/BookmarksPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import DeckDetailPage from './pages/DeckDetailPage.jsx';
import DecksPage from './pages/DecksPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ProgressPage from './pages/ProgressPage.jsx';
import QuizResultPage from './pages/QuizResultPage.jsx';
import ReviewPage from './pages/ReviewPage.jsx';
import SignupPage from './pages/SignupPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/decks" element={<DecksPage />} />
        <Route path="/decks/:deckId" element={<DeckDetailPage />} />
        <Route path="/review" element={<ReviewPage />} />
        <Route path="/bookmarks" element={<BookmarksPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/quizzes/:quizId" element={<QuizResultPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
