import type { FormSchema } from '@dfe/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { FormRenderer } from './FormRenderer';

const definition: FormSchema = {
  steps: [
    {
      id: 'stp_1',
      title: 'Company',
      sections: [
        {
          id: 'sec_1',
          title: '',
          fields: [
            { id: 'fld_company', name: 'company', label: 'Company', type: 'text', required: true },
            {
              id: 'fld_size',
              name: 'size',
              label: 'Size',
              type: 'radio',
              required: true,
              options: [
                { id: 'opt_small', label: 'Small', value: 'small' },
                { id: 'opt_large', label: 'Large', value: 'large' },
              ],
            },
            { id: 'fld_staff', name: 'staff', label: 'Employees', type: 'number', required: false },
            { id: 'fld_vat', name: 'vat', label: 'VAT', type: 'text', required: true },
          ],
        },
      ],
    },
    {
      id: 'stp_2',
      title: 'Documents',
      sections: [
        {
          id: 'sec_2',
          title: '',
          fields: [
            { id: 'fld_email', name: 'email', label: 'Email', type: 'email', required: true },
          ],
        },
      ],
    },
  ],
};

/**
 * Regression test for the flow after a migration: the user lands on a later
 * step, goes back, fails validation once, fixes the answers and moves on.
 * Fixed notices must stay in place (marked as fixed) so the page does not
 * jump under the pointer.
 */
it('moves on after fixing a changed question, keeping the fixed notice in place', async () => {
  const user = userEvent.setup();
  renderWithTheme(
    <FormRenderer
      formId="f"
      definition={definition}
      initialAnswers={{ fld_company: 'Acme', fld_staff: 42 }}
      initialStepId="stp_2"
      notices={[
        {
          kind: 'NEEDS_FIX',
          fieldId: 'fld_size',
          reason: 'gone',
          previousValue: 'opt_medium',
          previousDisplay: 'Medium',
        },
      ]}
      onSubmit={vi.fn()}
      onChange={vi.fn()}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect((await screen.findAllByText('This field is required')).length).toBe(2);
  expect(screen.getByText('gone')).toBeInTheDocument();

  await user.click(screen.getByRole('radio', { name: 'Small' }));
  expect(screen.getByText('Fixed: gone')).toBeInTheDocument();
  expect(screen.getByText('Medium')).toBeInTheDocument();
  await user.type(screen.getByLabelText(/^VAT/), 'GB1');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('heading', { name: 'Documents' })).toBeInTheDocument();
});
