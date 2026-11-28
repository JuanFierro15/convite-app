import { Routes } from '@angular/router';
import { arrivalsGuard, authGuard, roleGuard } from './core';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'eventos',
    pathMatch: 'full',
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'eventos',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/eventos/lista/event-list.page').then((m) => m.EventListPage),
  },
  {
    path: 'eventos/nuevo',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/eventos/formulario/event-form.page').then((m) => m.EventFormPage),
  },
  {
    path: 'eventos/:id/editar',
    canActivate: [authGuard, roleGuard],
    loadComponent: () =>
      import('./features/eventos/formulario/event-form.page').then((m) => m.EventFormPage),
  },
  {
    path: 'eventos/:id/panel',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/eventos/panel/event-dashboard.page').then((m) => m.EventDashboardPage),
  },
  {
    path: 'eventos/:id/llegadas',
    canActivate: [arrivalsGuard],
    loadComponent: () =>
      import('./features/llegadas/registro/arrivals.page').then((m) => m.ArrivalsPage),
  },
  {
    path: 'eventos/:id/invitaciones',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/invitaciones/lista/invitation-list.page').then(
        (m) => m.InvitationListPage,
      ),
  },
  {
    path: 'eventos/:id/invitaciones/envio',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/invitaciones/envio/invitation-send.page').then(
        (m) => m.InvitationSendPage,
      ),
  },
  {
    path: 'eventos/:id/invitaciones/recordatorios',
    canActivate: [authGuard],
    data: { mode: 'reminder' },
    loadComponent: () =>
      import('./features/invitaciones/envio/invitation-send.page').then(
        (m) => m.InvitationSendPage,
      ),
  },
  {
    path: 'eventos/:id/invitaciones/:invitationId',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/invitaciones/detalle/invitation-detail.page').then(
        (m) => m.InvitationDetailPage,
      ),
  },
  {
    path: 'eventos/:id/respuestas',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/respuestas/lista/rsvp-log.page').then((m) => m.RsvpLogPage),
  },
  {
    path: 'eventos/:id/regalos',
    canActivate: [authGuard, roleGuard],
    loadComponent: () =>
      import('./features/regalos/lista/gift-list.page').then((m) => m.GiftListPage),
  },
  {
    path: 'eventos/:id/presupuesto',
    canActivate: [authGuard, roleGuard],
    loadComponent: () =>
      import('./features/presupuesto/lista/budget.page').then((m) => m.BudgetPage),
  },
  {
    path: 'eventos/:id/presupuesto/categorias',
    canActivate: [authGuard, roleGuard],
    loadComponent: () =>
      import('./features/presupuesto/categorias/categories.page').then((m) => m.CategoriesPage),
  },
  {
    path: 'eventos/:id/presupuesto/gastos/:expenseId',
    canActivate: [authGuard, roleGuard],
    loadComponent: () =>
      import('./features/presupuesto/gasto/expense-detail.page').then((m) => m.ExpenseDetailPage),
  },
  {
    path: 'eventos/:id/perfiles',
    canActivate: [authGuard, roleGuard],
    loadComponent: () => import('./features/perfiles/profiles.page').then((m) => m.ProfilesPage),
  },
  {
    path: 'eventos/:id/tareas',
    canActivate: [authGuard],
    loadComponent: () => import('./features/tareas/lista/tasks.page').then((m) => m.TasksPage),
  },
  {
    path: 'eventos/:id/galeria',
    canActivate: [authGuard],
    loadComponent: () => import('./features/galeria/gallery.page').then((m) => m.GalleryPage),
  },
  {
    path: 'i/:code',
    data: { audience: 'guest' },
    loadComponent: () =>
      import('./features/invitado/invitacion/guest-invitation.page').then(
        (m) => m.GuestInvitationPage,
      ),
  },
  {
    path: 'i/:code/regalos',
    data: { audience: 'guest' },
    loadComponent: () =>
      import('./features/invitado/regalos/guest-gifts.page').then((m) => m.GuestGiftsPage),
  },
  {
    path: '**',
    redirectTo: 'eventos',
  },
];
