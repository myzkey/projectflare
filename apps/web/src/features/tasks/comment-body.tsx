import { Text, TextButton } from "@projectflare/ui";
import { useState } from "react";

export function CommentBody(props: { body: string; moreLabel: string; lessLabel: string }) {
  const [expanded, setExpanded] = useState(false);
  const limit = 280;
  const shouldTruncate = props.body.length > limit;
  const text = shouldTruncate && !expanded ? `${props.body.slice(0, limit).trimEnd()}...` : props.body;

  return (
    <>
      <Text as="p" preserveLines={true}>
        {text}
      </Text>
      {shouldTruncate && (
        <TextButton onClick={() => setExpanded((current) => !current)}>
          {expanded ? props.lessLabel : props.moreLabel}
        </TextButton>
      )}
    </>
  );
}
