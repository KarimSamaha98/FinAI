import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { ProtectedRoute } from './ProtectedRoute'
import { LoginPage } from '../features/auth/LoginPage'
import { HomeScreen } from '../features/home/HomeScreen'
import { AccountsScreen } from '../features/accounts/AccountsScreen'
import { AccountSettingsPage } from '../features/accounts/AccountSettingsPage'
import { ImportWizardPage } from '../features/import/ImportWizardPage'
import { ChartsPage } from '../features/charts/ChartsPage'
import { InsightTransactionsPage } from '../features/charts/InsightTransactionsPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { PeopleRedirect, PersonRedirect, SharedPage } from '../features/people/SharedPage'
import { NotificationsPage } from '../features/notifications/NotificationsPage'
import { InvitePage } from '../features/invite/InvitePage'
import { JoinGroupPage } from '../features/expense-groups/JoinGroupPage'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  // Public: someone invited through a shared cost lands here, signs up and is connected.
  { path: '/invite/:token', element: <InvitePage /> },
  // Public: someone with a group's link (a trip, an event) picks who they are, signs up and joins.
  { path: '/join/:token', element: <JoinGroupPage /> },
  {
    path: '/',
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomeScreen /> },
          { path: 'accounts', element: <AccountsScreen /> },
          { path: 'import', element: <ImportWizardPage /> },
          // Imports used to start per account; old links land on the shared import flow.
          { path: 'accounts/:id/import', element: <Navigate to="/import" replace /> },
          { path: 'accounts/:id/settings', element: <AccountSettingsPage /> },
          { path: 'insights', element: <ChartsPage /> },
          // An Insights breakdown's "Show all": a sub-page with the same URL params.
          { path: 'insights/transactions', element: <InsightTransactionsPage /> },
          { path: 'settings', element: <SettingsPage /> },
          // Groups and people: one group's (?group=id) or person's (?selected=id) balance and activity.
          { path: 'shared', element: <SharedPage /> },
          // The page used to be People.
          { path: 'people', element: <PeopleRedirect /> },
          { path: 'people/:contactId', element: <PersonRedirect /> },
          // Requests to answer (connection requests) and updates (answers to the user's own).
          { path: 'notifications', element: <NotificationsPage /> },
          // Notifications used to be called the Inbox.
          { path: 'inbox', element: <Navigate to="/notifications" replace /> },
        ],
      },
    ],
  },
])
