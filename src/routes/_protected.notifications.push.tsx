import { createFileRoute } from '@tanstack/react-router';
import { PushSetupPage } from '../features/notifications/PushSetupPage';

export const Route = createFileRoute('/_protected/notifications/push')({
  component: PushSetupPage
});
