import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type CustomEmoji, workspaceQueryKey, workspaceSegment } from "@/shared/api";

const customEmojisKey = (workspaceId: string | null) => workspaceQueryKey(workspaceId, workspaceSegment.customEmojis);

/** The organization's own emoji, by name: kept for a while, since they change seldom. */
export function useCustomEmojis(workspaceId: string | null) {
  const query = useQuery({
    queryKey: customEmojisKey(workspaceId),
    queryFn: () => api.customEmojis(workspaceId ?? ""),
    enabled: Boolean(workspaceId),
    staleTime: 5 * 60_000,
  });
  return { emojis: query.data ?? [], isPending: query.isPending && Boolean(workspaceId) };
}

const byName = (emojis: CustomEmoji[]) => [...emojis].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

export function useCreateCustomEmoji(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; file: File }) => {
      const body = new FormData();
      body.set("name", input.name);
      body.set("file", input.file);
      return api.createCustomEmoji(workspaceId ?? "", body);
    },
    onSuccess: (emoji) =>
      queryClient.setQueryData<CustomEmoji[]>(customEmojisKey(workspaceId), (current) =>
        byName([...(current ?? []), emoji]),
      ),
  });
}

/** Deletes one. Its reactions went with it: the comments shown leave out a reaction with an emoji not in the list. */
export function useDeleteCustomEmoji(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (emojiId: string) => api.deleteCustomEmoji(workspaceId ?? "", emojiId),
    onSuccess: (emoji) =>
      queryClient.setQueryData<CustomEmoji[]>(customEmojisKey(workspaceId), (current) =>
        (current ?? []).filter((each) => each.id !== emoji.id),
      ),
  });
}
