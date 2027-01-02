//! Finds the groups in a net: memories that are tied to each other more than to all others. It is the
//! method of Louvain (Blondel and others, 2008), and the same net always has the same groups.
use std::collections::{BTreeMap, HashMap};

/// Below 1, the groups are larger.
const FINE: f64 = 1.0;

/// The number of the group for each of `n` memories, the largest group first. None for one that is alone.
pub fn circles(n: usize, ties: &[(usize, usize, f64, usize)]) -> Vec<Option<usize>> {
    let mut of: Vec<usize> = (0..n).collect();
    let mut net: Vec<BTreeMap<usize, f64>> = vec![BTreeMap::new(); n];
    for (a, b, much, _) in ties.iter().filter(|t| t.0 != t.1 && t.2 > 0.0) {
        *net[*a].entry(*b).or_default() += much;
        *net[*b].entry(*a).or_default() += much;
    }
    // Each round makes one node out of every group of the last one.
    loop {
        let groups = moved(&net);
        let mut names = BTreeMap::new();
        for group in &groups {
            let next = names.len();
            names.entry(*group).or_insert(next);
        }
        if names.len() == net.len() {
            break;
        }
        of.iter_mut().for_each(|own| *own = names[&groups[*own]]);
        let mut next: Vec<BTreeMap<usize, f64>> = vec![BTreeMap::new(); names.len()];
        for (a, to) in net.iter().enumerate() {
            for (b, much) in to {
                *next[names[&groups[a]]].entry(names[&groups[*b]]).or_default() += much;
            }
        }
        net = next;
    }
    let mut size: HashMap<usize, usize> = HashMap::new();
    of.iter().for_each(|own| *size.entry(*own).or_default() += 1);
    let mut order: Vec<usize> = size.keys().copied().filter(|own| size[own] > 1).collect();
    order.sort_by_key(|own| (std::cmp::Reverse(size[own]), *own));
    let order: HashMap<usize, usize> =
        order.into_iter().enumerate().map(|(n, own)| (own, n)).collect();
    of.iter().map(|own| order.get(own).copied()).collect()
}
/// Moves each node to the group of a neighbor as long as that makes the groups better.
fn moved(net: &[BTreeMap<usize, f64>]) -> Vec<usize> {
    let weight: Vec<f64> = net.iter().map(|to| to.values().sum()).collect();
    let all: f64 = weight.iter().sum();
    let mut of: Vec<usize> = (0..net.len()).collect();
    if all <= 0.0 {
        return of;
    }
    let mut sum = weight.clone();
    for _ in 0..50 {
        let mut some = false;
        for n in 0..net.len() {
            let mut to: BTreeMap<usize, f64> = BTreeMap::new();
            for (b, much) in net[n].iter().filter(|(b, _)| **b != n) {
                *to.entry(of[*b]).or_default() += much;
            }
            let old = of[n];
            sum[old] -= weight[n];
            let good = |group: usize, much: f64| much - FINE * sum[group] * weight[n] / all;
            let mut best = (old, good(old, to.get(&old).copied().unwrap_or(0.0)));
            for (group, much) in &to {
                let own = good(*group, *much);
                if own > best.1 + 1e-9 {
                    best = (*group, own);
                }
            }
            sum[best.0] += weight[n];
            of[n] = best.0;
            some |= best.0 != old;
        }
        if !some {
            break;
        }
    }
    of
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_groups_with_one_tie_between_them_stay_two() {
        let tie = |a, b, much| (a, b, much, 2);
        let ties = [
            tie(0, 1, 1.0),
            tie(1, 2, 1.0),
            tie(0, 2, 1.0),
            tie(3, 4, 1.0),
            tie(4, 5, 1.0),
            tie(3, 5, 1.0),
            tie(5, 6, 1.0),
            tie(2, 3, 0.2),
        ];
        let found = circles(8, &ties);
        // The larger one is the first, and a memory without a tie is in none.
        assert_eq!(found[..3], [Some(1); 3]);
        assert_eq!(found[3..7], [Some(0); 4]);
        assert_eq!(found[7], None);
        assert_eq!(found, circles(8, &ties));
        assert_eq!(circles(2, &[]), [None, None]);
    }
}
