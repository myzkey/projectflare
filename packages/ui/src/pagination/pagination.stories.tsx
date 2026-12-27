import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { Pagination, type PaginationProps } from "./pagination";

function ControlledPagination(props: PaginationProps) {
  const [page, setPage] = useState(props.page);
  return (
    <Pagination
      {...props}
      page={page}
      onChange={(next) => {
        setPage(next);
        props.onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Navigation/Pagination",
  component: Pagination,
  args: {
    page: 1,
    pageCount: 3,
    onChange: fn(),
    label: "Pages",
    previousLabel: "Previous page",
    nextLabel: "Next page",
  },
  render: (args) => <ControlledPagination {...args} />,
} satisfies Meta<typeof Pagination>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstPage: Story = {
  args: { summary: "1–50 of 120" },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("navigation", { name: "Pages" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "1" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await expect(args.onChange).toHaveBeenLastCalledWith(2);
    await expect(canvas.getByRole("button", { name: "2" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(canvas.getByRole("button", { name: "3" }));
    await expect(canvas.getByRole("button", { name: "Next page" })).toBeDisabled();
  },
};

/** Many pages: the first, the last and the neighbours of the current one, with gaps between. */
export const ManyPages: Story = {
  args: { page: 10, pageCount: 20, summary: "451–500 of 1,000" },
  play: async ({ canvas }) => {
    const pages = canvas
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter(Boolean);
    await expect(pages).toEqual(["1", "9", "10", "11", "20"]);
  },
};

/** One page: only the summary is shown. */
export const SinglePage: Story = {
  args: { pageCount: 1, summary: "12 tasks" },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("navigation")).not.toBeInTheDocument();
    await expect(canvas.getByText("12 tasks")).toBeInTheDocument();
  },
};
