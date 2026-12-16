import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import type { ComponentProps, ReactNode } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { errorMessage } from '@/core/api/client';
import type { Role } from '@/core/api/types';
import { formatMonthYear } from '@/core/time/format';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAvatarUpload, useMe } from '@/features/profile/api';
import { useI18n, type Lang } from '@/i18n/I18nProvider';
import type { StringKey } from '@/i18n/strings';
import { makeStyles, useTheme, useThemeContext, type ThemePreference } from '@/theme/ThemeProvider';
import { Avatar, Badge, Button, Card, Divider, ErrorState, Screen, SegmentedControl, Skeleton, Text } from '@/ui';

const ROLE_LABEL: Record<Role, StringKey> = { employee: 'roleEmployee', manager: 'roleManager', admin: 'roleAdmin' };

export default function ProfileScreen() {
  const t = useTheme();
  const s = useStyles();
  const { t: tr, lang, setLang } = useI18n();
  const { signOut } = useAuth();
  const { preference, setPreference } = useThemeContext();
  const me = useMe();
  const avatar = useAvatarUpload();

  const confirmSignOut = () =>
    Alert.alert(tr('signOutQ'), tr('signOutBody'), [
      { text: tr('cancel'), style: 'cancel' },
      { text: tr('signOut'), style: 'destructive', onPress: () => void signOut() },
    ]);

  const changeAvatar = () => avatar.mutate(undefined, { onError: (e) => Alert.alert(tr('couldntUpdatePhoto'), errorMessage(e)) });

  return (
    <Screen title={tr('profileTitle')} refreshing={me.isRefetching} onRefresh={() => me.refetch()}>
      {me.isPending ? (
        <Card style={s.identity}>
          <Skeleton width={88} height={88} radius={44} />
          <Skeleton width={160} height={20} />
          <Skeleton width={200} height={14} />
        </Card>
      ) : me.isError || !me.data ? (
        <ErrorState message={errorMessage(me.error)} onRetry={() => me.refetch()} retrying={me.isFetching} />
      ) : (
        <Card style={s.identity}>
          <Pressable onPress={changeAvatar} accessibilityRole="button" accessibilityLabel={tr('changePhoto')} disabled={avatar.isPending}>
            <Avatar name={me.data.name} uri={me.data.avatarUrl} size={88} />
            <View style={s.camera}>
              <Ionicons name={avatar.isPending ? 'hourglass-outline' : 'camera'} size={14} color={t.colors.onPrimary} />
            </View>
          </Pressable>
          <Text variant="title" style={{ marginTop: 8 }}>
            {me.data.name}
          </Text>
          <Text color="textMuted">{me.data.email}</Text>
          <View style={{ marginTop: 8 }}>
            <Badge tone="accent" label={tr(ROLE_LABEL[me.data.role])} />
          </View>
        </Card>
      )}

      {me.data ? (
        <Card padded={false}>
          <Row icon="flag-outline" label={tr('weeklyTarget')}>
            <Text variant="monoStrong" tabular>
              {me.data.weeklyTargetHours} {tr('h')}
            </Text>
          </Row>
          <Divider />
          <Row icon="calendar-outline" label={tr('memberSince')}>
            <Text variant="bodyStrong">{formatMonthYear(new Date(me.data.createdAt))}</Text>
          </Row>
        </Card>
      ) : null}

      <Card style={{ gap: 12 }}>
        <Text variant="heading">{tr('language')}</Text>
        <SegmentedControl<Lang>
          options={[
            { value: 'en', label: 'English' },
            { value: 'ar', label: 'العربية' },
          ]}
          value={lang}
          onChange={setLang}
        />
        <Text variant="heading" style={{ marginTop: 6 }}>
          {tr('appearance')}
        </Text>
        <SegmentedControl<ThemePreference>
          options={[
            { value: 'system', label: tr('system') },
            { value: 'light', label: tr('light') },
            { value: 'dark', label: tr('dark') },
          ]}
          value={preference}
          onChange={setPreference}
        />
      </Card>

      <Button label={tr('signOut')} icon="log-out-outline" variant="danger" onPress={confirmSignOut} />
      <Text variant="caption" color="textSubtle" align="center">
        {tr('version', { version: Constants.expoConfig?.version ?? '1.0.0' })}
      </Text>
    </Screen>
  );
}

function Row({ icon, label, children }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; children: ReactNode }) {
  const t = useTheme();
  const s = useStyles();
  return (
    <View style={s.row}>
      <Ionicons name={icon} size={20} color={t.colors.textMuted} />
      <Text style={{ flex: 1 }}>{label}</Text>
      {children}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  identity: { alignItems: 'center', gap: 2, paddingVertical: t.spacing.xxl, marginTop: t.spacing.sm },
  camera: {
    position: 'absolute',
    end: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: t.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: t.colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, paddingHorizontal: t.spacing.lg, paddingVertical: t.spacing.lg },
}));
