import { useRef } from 'react';

import {
  stampSubmission,
  toMaterialIssueRequestBody,
  type MaterialIssueRequestInput,
  type SubmissionStamp,
} from './material-issue-request-body';
import type { MaterialIssueRequestCreate } from './types';

export interface PublishSubmission {
  build: (input: MaterialIssueRequestInput) => MaterialIssueRequestCreate | null;
}

export const usePublishSubmission = (): PublishSubmission => {
  const stampRef = useRef<SubmissionStamp | null>(null);

  return {
    build: (input) => {
      const stamp = stampSubmission(stampRef.current, input, new Date());

      stampRef.current = stamp;

      return toMaterialIssueRequestBody(input, stamp.at);
    },
  };
};
