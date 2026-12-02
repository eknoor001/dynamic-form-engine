import type { DraftNotice, FieldDefinition, FormSchema } from '@dfe/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/render';
import { FormRenderer, type FormRendererProps } from './FormRenderer';

const field = (
  id: string,
  label: string,
  extra: Partial<FieldDefinition> = {},
): FieldDefinition => ({
  id,
  name: id.replace('fld_', ''),
  label,
  type: 'text',
  required: false,
  ...extra,
});

const definition: FormSchema = {
  steps: [
    {
      id: 'stp_company',
      title: 'Company',
      sections: [
        {
          id: 'sec_1',
          title: 'Basics',
          fields: [
            field('fld_name', 'Company name', { required: true }),
            field('fld_staff', 'Employees', { type: 'number' }),
            field('fld_size', 'Size', {
              type: 'radio',
              options: [
                { id: 'opt_small', label: 'Small', value: 'small' },
                { id: 'opt_large', label: 'Large', value: 'large' },
              ],
            }),
          ],
        },
      ],
    },
    {
      id: 'stp_contact',
      title: 'Contact',
      sections: [
        {
          id: 'sec_2',
          title: '',
          fields: [field('fld_email', 'Email', { type: 'email', required: true })],
        },
      ],
    },
  ],
};

function setup(props: Partial<FormRendererProps> = {}) {
  const onSubmit = vi.fn(async () => undefined);
  const onChange = vi.fn();
  renderWithTheme(
    <FormRenderer
      formId="f1"
      definition={definition}
      initialAnswers={{}}
      initialStepId={null}
      notices={[]}
      onSubmit={onSubmit}
      onChange={onChange}
      {...props}
    />,
  );
  return { onSubmit, onChange, user: userEvent.setup() };
}

describe('FormRenderer', () => {
  it('renders the first step from the definition, with no form-specific code', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Company' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Company name/)).toBeRequired();
    expect(screen.getByLabelText('Employees')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Large' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Email/)).not.toBeInTheDocument();
  });

  it('blocks "Next" until the step is valid', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('This field is required')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Company' })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Company name/), 'Acme');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { name: 'Contact' })).toBeInTheDocument();
  });

  it('clears an error as soon as the answer is fixed, without leaving the field', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('This field is required')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Company name/), 'A');
    await waitFor(() =>
      expect(screen.queryByText('This field is required')).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText(/Company name/)).toHaveFocus();
  });

  it('reports answers (keyed by field id) and the current step for autosave', async () => {
    const { user, onChange } = setup();
    await user.type(screen.getByLabelText(/Company name/), 'Ac');
    await user.click(screen.getByRole('radio', { name: 'Large' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ fld_name: 'Ac', fld_size: 'opt_large' }),
      'stp_company',
    );
  });

  it('explains changed questions after a migration', () => {
    const notices: DraftNotice[] = [
      {
        kind: 'NEEDS_FIX',
        fieldId: 'fld_size',
        reason: 'The choice "Medium" is no longer available.',
        previousDisplay: 'Medium',
      },
      { kind: 'NEW_FIELD', fieldId: 'fld_staff', required: true },
    ];
    setup({ notices });
    expect(screen.getByText('The choice "Medium" is no longer available.')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();
    expect(screen.getByText(/New · required/)).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
  });

  it('reviews answers with the form labels, then submits', async () => {
    const { user, onSubmit } = setup({
      initialAnswers: { fld_name: 'Acme', fld_size: 'opt_small', fld_email: 'a@acme.test' },
      initialStepId: 'stp_contact',
    });
    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByText('Small')).toBeInTheDocument();
    expect(screen.getByText('a@acme.test')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          fld_name: 'Acme',
          fld_size: 'opt_small',
          fld_email: 'a@acme.test',
        }),
      ),
    );
  });

  it('shows server-side errors on the right field and step', async () => {
    const onSubmit = vi.fn(async () => ({
      fieldErrors: { fld_name: 'Name is already registered' },
    }));
    const { user } = setup({
      initialAnswers: { fld_name: 'Acme', fld_email: 'a@acme.test' },
      initialStepId: 'stp_contact',
      onSubmit,
    });
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(await screen.findByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Name is already registered')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Company' })).toBeInTheDocument();
  });
});
