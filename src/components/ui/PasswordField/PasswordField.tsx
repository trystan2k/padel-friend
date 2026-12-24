import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../Icon/Icon';
import { TextField, type TextFieldProps } from '../TextField/TextField';

type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'autoComplete' | 'trailingAction'> & {
  autoComplete: 'current-password' | 'new-password';
};

export function PasswordField(props: PasswordFieldProps) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      // The name states the action, so the button carries no pressed state on top of it.
      trailingAction={{
        label: t(visible ? 'auth.hidePassword' : 'auth.showPassword'),
        icon: <Icon name={visible ? 'eye-off' : 'eye'} />,
        onClick: () => setVisible((current) => !current)
      }}
    />
  );
}
