import {
  AppShell,
  Avatar,
  Badge,
  Burger,
  Container,
  Group,
  Menu,
  NavLink,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconClipboardList, IconFileCheck, IconLogout, IconSettings } from '@tabler/icons-react';
import { NavLink as RouterNavLink, Outlet, useNavigate } from 'react-router';
import { useCurrentUser, useLogout } from '../features/auth/useAuth';

const NAV = [
  { to: '/forms', label: 'Forms', icon: IconClipboardList, adminOnly: false },
  { to: '/submissions', label: 'My submissions', icon: IconFileCheck, adminOnly: false },
  { to: '/admin', label: 'Admin', icon: IconSettings, adminOnly: true },
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

/** Header with navigation and the user menu; pages render below it. */
export function AppLayout() {
  const { data: user } = useCurrentUser();
  const logout = useLogout();
  const navigate = useNavigate();
  const [opened, { toggle, close }] = useDisclosure(false);

  const links = NAV.filter((item) => !item.adminOnly || user?.role === 'admin');
  const signOut = () => {
    logout.mutate(undefined, { onSettled: () => void navigate('/login', { replace: true }) });
  };

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 260, breakpoint: 'sm', collapsed: { desktop: true, mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Group gap="lg" wrap="nowrap">
              <Burger
                opened={opened}
                onClick={toggle}
                hiddenFrom="sm"
                size="sm"
                aria-label="Menu"
              />
              <Text fw={700} c="indigo">
                Form Engine
              </Text>
              <Group gap={4} visibleFrom="sm">
                {links.map((item) => (
                  <NavLink
                    key={item.to}
                    component={RouterNavLink}
                    to={item.to}
                    label={item.label}
                    leftSection={<item.icon size={16} />}
                    w="auto"
                    style={{ borderRadius: 'var(--mantine-radius-md)' }}
                  />
                ))}
              </Group>
            </Group>

            {user && (
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <UnstyledButton aria-label="Account menu">
                    <Group gap="xs" wrap="nowrap">
                      <Avatar color="indigo" radius="xl" size="sm">
                        {initials(user.name)}
                      </Avatar>
                      <Text size="sm" visibleFrom="xs">
                        {user.name}
                      </Text>
                      {user.role === 'admin' && (
                        <Badge size="xs" variant="light">
                          Admin
                        </Badge>
                      )}
                    </Group>
                  </UnstyledButton>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>{user.email}</Menu.Label>
                  <Menu.Item leftSection={<IconLogout size={16} />} onClick={signOut}>
                    Sign out
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            )}
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Navbar p="md">
        <Stack gap={4}>
          {links.map((item) => (
            <NavLink
              key={item.to}
              component={RouterNavLink}
              to={item.to}
              label={item.label}
              leftSection={<item.icon size={18} />}
              onClick={close}
            />
          ))}
        </Stack>
      </AppShell.Navbar>

      <AppShell.Main>
        <Container size="lg" px={0}>
          <Outlet />
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
