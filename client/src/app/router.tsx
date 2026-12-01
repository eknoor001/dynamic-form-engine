import { createBrowserRouter, createMemoryRouter, Navigate, type RouteObject } from 'react-router';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { RedirectIfSignedIn, RequireAuth } from '../features/auth/guards';
import { FormsListPage } from '../features/forms/FormsListPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { AppLayout } from './AppLayout';

// Bigger pages are loaded on first visit, keeping the first download small.
const fillForm = async () => ({
  Component: (await import('../features/fill/FillFormPage')).FillFormPage,
});
const submissionsList = async () => ({
  Component: (await import('../features/submissions/SubmissionsPages')).SubmissionsListPage,
});
const submission = async () => ({
  Component: (await import('../features/submissions/SubmissionsPages')).SubmissionPage,
});
const adminForms = async () => {
  const { AdminFormsPage } = await import('../features/admin/AdminFormsPage');
  return {
    Component: () => (
      <RequireAuth role="admin">
        <AdminFormsPage />
      </RequireAuth>
    ),
  };
};
const formBuilder = async () => {
  const { FormBuilderPage } = await import('../features/builder/FormBuilderPage');
  return {
    Component: () => (
      <RequireAuth role="admin">
        <FormBuilderPage />
      </RequireAuth>
    ),
  };
};

export const routes: RouteObject[] = [
  {
    path: '/login',
    element: (
      <RedirectIfSignedIn>
        <LoginPage />
      </RedirectIfSignedIn>
    ),
  },
  {
    path: '/register',
    element: (
      <RedirectIfSignedIn>
        <RegisterPage />
      </RedirectIfSignedIn>
    ),
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Navigate to="/forms" replace /> },
      { path: 'forms', element: <FormsListPage /> },
      { path: 'forms/:formId', lazy: fillForm },
      { path: 'submissions', lazy: submissionsList },
      { path: 'submissions/:submissionId', lazy: submission },
      { path: 'admin', lazy: adminForms },
      { path: 'admin/forms/:formId', lazy: formBuilder },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

/** Router for tests: starts at the given path without touching window.location. */
export function createTestRouter(initialPath = '/') {
  return createMemoryRouter(routes, { initialEntries: [initialPath] });
}
