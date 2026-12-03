import { t } from '@lingui/core/macro';
import {
  Alert,
  Badge,
  Card,
  Group,
  Loader,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title
} from '@mantine/core';
import { BarChart, DonutChart } from '@mantine/charts';
import { IconAlertTriangle, IconChartBar, IconPackage, IconRefresh } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { apiUrl } from '@lib/functions/Api';
import { ApiEndpoints } from '@lib/enums/ApiEndpoints';
import { formatDecimal } from '@lib/functions/Formatting';
import { useApi } from '../../contexts/ApiContext';
import PageTitle from '../../components/nav/PageTitle';

type InventoryPart = {
  pk: number;
  name?: string;
  full_name?: string;
  description?: string;
  total_in_stock?: number;
  minimum_stock?: number;
  category_detail?: { name?: string };
};

type StockItem = {
  pk: number;
  quantity?: number;
  allocated?: number;
  stock_value?: number | string;
  expired?: boolean;
  stale?: boolean;
  part_detail?: InventoryPart;
};

function toNumber(value: number | string | undefined): number {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

export default function SmartInventoryDashboard() {
  const api = useApi();

  const partsQuery = useQuery({
    queryKey: ['smart-inventory', 'parts'],
    staleTime: 60 * 1000,
    queryFn: () =>
      api
        .get(apiUrl(ApiEndpoints.part_list), {
          params: { active: true, category_detail: true, limit: 500 }
        })
        .then((response) => (response.data?.results ?? []) as InventoryPart[])
  });

  const stockQuery = useQuery({
    queryKey: ['smart-inventory', 'stock'],
    staleTime: 60 * 1000,
    queryFn: () =>
      api
        .get(apiUrl(ApiEndpoints.stock_item_list), {
          params: { in_stock: true, part_detail: true, limit: 500 }
        })
        .then((response) => (response.data?.results ?? []) as StockItem[])
  });

  const isLoading = partsQuery.isLoading || stockQuery.isLoading;
  const isError = partsQuery.isError || stockQuery.isError;

  const parts = partsQuery.data ?? [];
  const stock = stockQuery.data ?? [];

  const lowStock = parts.filter((part) => {
    const minimum = toNumber(part.minimum_stock);
    return minimum > 0 && toNumber(part.total_in_stock) < minimum;
  });

  const outOfStock = parts.filter((part) => toNumber(part.total_in_stock) <= 0);
  const expired = stock.filter((item) => item.expired);
  const stale = stock.filter((item) => item.stale);
  const stockValue = stock.reduce((total, item) => total + toNumber(item.stock_value), 0);
  const healthyCount = Math.max(0, parts.length - lowStock.length);

  const reorderItems = lowStock
    .map((part) => {
      const onHand = toNumber(part.total_in_stock);
      const minimum = toNumber(part.minimum_stock);
      const deficit = Math.max(0, minimum - onHand);
      const severity = onHand <= 0 ? 'Critical' : deficit >= minimum * 0.5 ? 'High' : 'Medium';
      return { part, onHand, minimum, deficit, severity };
    })
    .sort((a, b) => b.deficit - a.deficit)
    .slice(0, 8);

  const categoryValues = new Map<string, number>();
  stock.forEach((item) => {
    const category = item.part_detail?.category_detail?.name || t`Uncategorized`;
    categoryValues.set(category, (categoryValues.get(category) ?? 0) + toNumber(item.stock_value));
  });

  const categoryChart = Array.from(categoryValues.entries())
    .map(([name, value]) => ({ category: name, value: Math.round(value * 100) / 100 }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const healthChart = [
    { name: t`Healthy`, value: healthyCount, color: 'green' },
    { name: t`Low stock`, value: lowStock.length, color: 'yellow' },
    { name: t`Out of stock`, value: outOfStock.length, color: 'red' }
  ].filter((item) => item.value > 0);

  return (
    <>
      <PageTitle title={t`Smart Inventory Dashboard`} />
      <Stack gap='lg' p='md'>
        <Group justify='space-between' align='center'>
          <div>
            <Title order={2}>{t`Smart Inventory Dashboard`}</Title>
            <Text c='dimmed' size='sm'>{t`Live inventory health and rule-based reorder guidance`}</Text>
          </div>
          <Badge variant='light' leftSection={<IconRefresh size={14} />}>{t`Live data`}</Badge>
        </Group>

        {isLoading && (
          <Group justify='center' p='xl'><Loader /></Group>
        )}

        {isError && (
          <Alert color='red' title={t`Unable to load inventory data`} icon={<IconAlertTriangle />}>
            {t`Check that you have view permission for parts and stock items.`}
          </Alert>
        )}

        {!isLoading && !isError && (
          <>
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
              <Card withBorder>
                <Text size='sm' c='dimmed'>{t`Active parts`}</Text>
                <Title order={3}>{parts.length}</Title>
              </Card>
              <Card withBorder>
                <Text size='sm' c='dimmed'>{t`Stock value`}</Text>
                <Title order={3}>{formatDecimal(stockValue)}</Title>
              </Card>
              <Card withBorder>
                <Text size='sm' c='dimmed'>{t`Low stock`}</Text>
                <Title order={3} c='yellow'>{lowStock.length}</Title>
              </Card>
              <Card withBorder>
                <Text size='sm' c='dimmed'>{t`Out of stock`}</Text>
                <Title order={3} c='red'>{outOfStock.length}</Title>
              </Card>
            </SimpleGrid>

            <SimpleGrid cols={{ base: 1, lg: 2 }}>
              <Card withBorder>
                <Group justify='space-between' mb='md'>
                  <Text fw={600}>{t`Inventory health`}</Text>
                  <IconChartBar size={18} />
                </Group>
                {healthChart.length > 0 ? (
                  <DonutChart
                    data={healthChart}
                    withLabels
                    withTooltip
                    size={220}
                    thickness={22}
                  />
                ) : (
                  <Text c='dimmed'>{t`No inventory health data available`}</Text>
                )}
              </Card>

              <Card withBorder>
                <Group justify='space-between' mb='md'>
                  <Text fw={600}>{t`Stock value by category`}</Text>
                  <IconPackage size={18} />
                </Group>
                {categoryChart.length > 0 ? (
                  <BarChart
                    h={220}
                    data={categoryChart}
                    dataKey='category'
                    series={[{ name: 'value', color: 'blue' }]}
                    tickLine='y'
                    withTooltip
                  />
                ) : (
                  <Text c='dimmed'>{t`No categorized stock value available`}</Text>
                )}
              </Card>
            </SimpleGrid>

            <Card withBorder>
              <Group justify='space-between' mb='md'>
                <div>
                  <Text fw={600}>{t`Smart reorder recommendations`}</Text>
                  <Text size='sm' c='dimmed'>{t`Based on current stock and configured minimum stock levels`}</Text>
                </div>
                <Badge color='blue' variant='light'>{t`Rule-based`}</Badge>
              </Group>

              {reorderItems.length === 0 ? (
                <Alert color='green' title={t`No reorder risk detected`}>
                  {t`All configured minimum stock levels are currently covered.`}
                </Alert>
              ) : (
                <Table.ScrollContainer minWidth={640}>
                  <Table striped highlightOnHover>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{t`Part`}</Table.Th>
                        <Table.Th>{t`On hand`}</Table.Th>
                        <Table.Th>{t`Minimum`}</Table.Th>
                        <Table.Th>{t`Suggested reorder`}</Table.Th>
                        <Table.Th>{t`Risk`}</Table.Th>
                        <Table.Th>{t`Coverage`}</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {reorderItems.map(({ part, onHand, minimum, deficit, severity }) => {
                        const coverage = minimum > 0 ? Math.min(100, (onHand / minimum) * 100) : 0;
                        return (
                          <Table.Tr key={part.pk}>
                            <Table.Td>
                              <Link to={`/part/${part.pk}/`} style={{ color: 'inherit' }}>
                                {part.full_name || part.name || t`Unnamed part`}
                              </Link>
                            </Table.Td>
                            <Table.Td>{formatDecimal(onHand)}</Table.Td>
                            <Table.Td>{formatDecimal(minimum)}</Table.Td>
                            <Table.Td><Text fw={600}>{formatDecimal(deficit)}</Text></Table.Td>
                            <Table.Td>
                              <Badge color={severity === 'Critical' ? 'red' : severity === 'High' ? 'orange' : 'yellow'}>
                                {severity}
                              </Badge>
                            </Table.Td>
                            <Table.Td>
                              <Progress value={coverage} color={coverage <= 25 ? 'red' : coverage < 60 ? 'yellow' : 'green'} size='sm' />
                            </Table.Td>
                          </Table.Tr>
                        );
                      })}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              )}
            </Card>

            <SimpleGrid cols={{ base: 1, sm: 3 }}>
              <Card withBorder>
                <Text size='sm' c='dimmed'>{t`Expired stock`}</Text>
                <Title order={3} c={expired.length ? 'red' : undefined}>{expired.length}</Title>
              </Card>
              <Card withBorder>
                <Text size='sm' c='dimmed'>{t`Stale stock`}</Text>
                <Title order={3} c={stale.length ? 'orange' : undefined}>{stale.length}</Title>
              </Card>
              <Card withBorder>
                <Text size='sm' c='dimmed'>{t`Reorder alerts`}</Text>
                <Title order={3} c={reorderItems.length ? 'blue' : undefined}>{reorderItems.length}</Title>
              </Card>
            </SimpleGrid>
          </>
        )}
      </Stack>
    </>
  );
}
