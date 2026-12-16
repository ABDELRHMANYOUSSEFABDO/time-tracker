import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from '@/core/api/client';
import type { Profile } from '@/core/api/types';
import { queryKeys } from '@/core/query';
import { useAuth } from '@/features/auth/AuthProvider';

export function useMe() {
  const { user, setUser } = useAuth();
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      const me = await api.get<Profile>('/auth/me');
      setUser(me);
      return me;
    },
    initialData: user ?? undefined,
    staleTime: 60_000,
  });
}

/** Pick → square crop → upload. Returns null when the user cancels. */
export function useAvatarUpload() {
  const qc = useQueryClient();
  const { setUser } = useAuth();
  return useMutation({
    mutationFn: async (): Promise<Profile | null> => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (result.canceled || !result.assets[0]) return null;
      const asset = result.assets[0];
      const type = asset.mimeType ?? 'image/jpeg';
      const form = new FormData();
      if (Platform.OS === 'web' && asset.file) {
        form.append('file', asset.file);
      } else {
        // React Native's FormData accepts { uri, name, type } file descriptors.
        form.append('file', { uri: asset.uri, name: asset.fileName ?? `avatar.${type.split('/')[1]}`, type } as unknown as Blob);
      }
      return api.post<Profile>('/auth/me/avatar', { body: form });
    },
    onSuccess: (profile) => {
      if (!profile) return;
      qc.setQueryData(queryKeys.me, profile);
      setUser(profile);
    },
  });
}
