export interface SampleQuery {
  name: string;
  description: string;
  sql: string;
  category: string;
}

export const SAMPLE_QUERIES: SampleQuery[] = [
  {
    name: 'List All Customers',
    description: 'Retrieve all customer records',
    category: 'Basic',
    sql: `SELECT c_customer_id, c_first_name, c_last_name, c_email_address, c_birth_country
FROM customer
ORDER BY c_customer_sk
LIMIT 20;`,
  },
  {
    name: 'Top Selling Items',
    description: 'Find the top 10 items by total sales revenue',
    category: 'Analytics',
    sql: `SELECT 
  i.i_item_desc,
  i.i_brand,
  i.i_category,
  SUM(ss.ss_ext_sales_price) AS total_revenue,
  SUM(ss.ss_quantity) AS total_quantity,
  SUM(ss.ss_net_profit) AS total_profit
FROM store_sales ss
JOIN item i ON ss.ss_item_sk = i.i_item_sk
GROUP BY i.i_item_desc, i.i_brand, i.i_category
ORDER BY total_revenue DESC
LIMIT 10;`,
  },
  {
    name: 'Sales by Store',
    description: 'Aggregate sales metrics per store location',
    category: 'Analytics',
    sql: `SELECT 
  s.s_store_name,
  s.s_city,
  s.s_state,
  COUNT(*) AS num_transactions,
  SUM(ss.ss_ext_sales_price) AS total_sales,
  AVG(ss.ss_sales_price) AS avg_sale_price,
  SUM(ss.ss_net_profit) AS total_profit
FROM store_sales ss
JOIN store s ON ss.ss_store_sk = s.s_store_sk
GROUP BY s.s_store_name, s.s_city, s.s_state
ORDER BY total_sales DESC;`,
  },
  {
    name: 'Monthly Sales Trend',
    description: 'Sales trend broken down by month',
    category: 'Time Series',
    sql: `SELECT 
  d.d_year,
  d.d_moy AS month,
  COUNT(*) AS num_sales,
  SUM(ss.ss_ext_sales_price) AS total_sales,
  SUM(ss.ss_net_profit) AS total_profit
FROM store_sales ss
JOIN date_dim d ON ss.ss_sold_date_sk = d.d_date_sk
GROUP BY d.d_year, d.d_moy
ORDER BY d.d_year, d.d_moy;`,
  },
  {
    name: 'Customer Spending Analysis',
    description: 'Analyze total spending per customer with ranking',
    category: 'Analytics',
    sql: `SELECT 
  c.c_first_name || ' ' || c.c_last_name AS customer_name,
  c.c_birth_country,
  COUNT(*) AS purchase_count,
  SUM(ss.ss_ext_sales_price) AS total_spent,
  AVG(ss.ss_sales_price) AS avg_purchase,
  RANK() OVER (ORDER BY SUM(ss.ss_ext_sales_price) DESC) AS spending_rank
FROM store_sales ss
JOIN customer c ON ss.ss_customer_sk = c.c_customer_sk
GROUP BY c.c_first_name, c.c_last_name, c.c_birth_country
ORDER BY total_spent DESC;`,
  },
  {
    name: 'Category Performance',
    description: 'Sales performance by product category',
    category: 'Analytics',
    sql: `SELECT 
  i.i_category,
  COUNT(DISTINCT i.i_item_sk) AS num_items,
  SUM(ss.ss_quantity) AS total_units_sold,
  SUM(ss.ss_ext_sales_price) AS total_revenue,
  SUM(ss.ss_net_profit) AS total_profit,
  ROUND(SUM(ss.ss_net_profit) / SUM(ss.ss_ext_sales_price) * 100, 2) AS profit_margin_pct
FROM store_sales ss
JOIN item i ON ss.ss_item_sk = i.i_item_sk
GROUP BY i.i_category
ORDER BY total_revenue DESC;`,
  },
  {
    name: 'Store Employee Efficiency',
    description: 'Revenue per employee by store',
    category: 'Analytics',
    sql: `SELECT 
  s.s_store_name,
  s.s_number_employees,
  SUM(ss.ss_ext_sales_price) AS total_revenue,
  ROUND(SUM(ss.ss_ext_sales_price) / s.s_number_employees, 2) AS revenue_per_employee
FROM store_sales ss
JOIN store s ON ss.ss_store_sk = s.s_store_sk
GROUP BY s.s_store_name, s.s_number_employees
ORDER BY revenue_per_employee DESC;`,
  },
  {
    name: 'Cross Join: Items × Stores',
    description: 'Show all item-store combination stats',
    category: 'Advanced',
    sql: `SELECT 
  i.i_brand,
  s.s_store_name,
  SUM(ss.ss_ext_sales_price) AS revenue,
  SUM(ss.ss_quantity) AS units
FROM store_sales ss
JOIN item i ON ss.ss_item_sk = i.i_item_sk
JOIN store s ON ss.ss_store_sk = s.s_store_sk
GROUP BY i.i_brand, s.s_store_name
HAVING SUM(ss.ss_ext_sales_price) > 50
ORDER BY revenue DESC
LIMIT 15;`,
  },
];
