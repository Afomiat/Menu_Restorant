import { configure } from '@testing-library/react';

// The full suite renders many dashboards at once; a 1 second wait (the default) is too short on a
// busy machine, so findBy and waitFor get up to 5 seconds before failing
configure({ asyncUtilTimeout: 5000 });
